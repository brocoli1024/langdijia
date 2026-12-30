"use server";
import { providerTypes } from "@/lib/provider";
import { createShelterPet } from "@/features/shelter/create-pet";
import { z } from "zod";
import { staff } from "@/server/staff";
import { db } from "@/server/db";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
export async function createPet(f: FormData) {
  const u = await staff();
  const id = await createShelterPet(db, u, f);
  if (!id) redirect("/shelter/pets/new?error=1");
  revalidatePath("/shelter");
  redirect("/shelter?created=" + id);
}
export async function updatePet(f: FormData) {
  const u = await staff();
  const p = z
    .object({
      id: z.string().min(1),
      name: z.string().trim().min(1).max(60),
      providerType: z.enum(providerTypes).optional(),
      status: z.enum([
        "AVAILABLE",
        "PENDING",
        "HOLD",
        "ADOPTED",
        "TRANSFERRED",
        "DECEASED",
      ]),
    })
    .parse(Object.fromEntries(f));
  const updated = await db.$transaction(async (tx) => {
    const row = await tx.pet.updateMany({
      where: {
        id: p.id,
        shelterId: u.shelterId,
        shelter: { disabledAt: null },
      },
      data: {
        name: p.name,
        providerType: p.providerType,
        status: p.status,
        childFit: f.get("childFit") === "on" ? true : null,
        petFit: f.get("petFit") === "on" ? true : null,
      },
    });
    if (!row.count) return false;
    await tx.auditLog.create({
      data: {
        actorId: u.id,
        entity: "Pet",
        entityId: p.id,
        action: "UPDATE",
        meta: JSON.stringify({ status: p.status }),
      },
    });
    return true;
  });
  if (!updated) redirect("/shelter?notice=pet-forbidden");
  revalidatePath("/shelter");
}
