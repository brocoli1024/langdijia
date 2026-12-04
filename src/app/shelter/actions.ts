"use server";
import { providerTypes } from "@/lib/provider";
import { createShelterPet } from "@/features/shelter/create-pet";
import { storage } from "@/server/adoption/attachments";
import { reallocatePetGifts } from "@/server/reallocate-pet-gifts";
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
  await db.$transaction(async (tx) => {
    const row = await tx.pet.updateMany({
      where: { id: p.id, shelterId: u.shelterId },
      data: {
        name: p.name,
        providerType: p.providerType,
        status: p.status,
        childFit: f.get("childFit") === "on" ? true : null,
        petFit: f.get("petFit") === "on" ? true : null,
      },
    });
    if (!row.count) throw Error("找不到毛孩");
    await tx.auditLog.create({
      data: {
        actorId: u.id,
        entity: "Pet",
        entityId: p.id,
        action: "UPDATE",
        meta: JSON.stringify({ status: p.status }),
      },
    });
    if (["ADOPTED", "TRANSFERRED", "DECEASED"].includes(p.status)) {
      await reallocatePetGifts(tx, p.id, u.shelterId!, u.id);
    }
  });
  revalidatePath("/shelter");
}
export async function usage(f: FormData) {
  const u = await staff();
  const p = z
    .object({
      amount: z.coerce.number().int().min(1).max(10000000),
      purpose: z.string().trim().min(1).max(300),
    })
    .parse(Object.fromEntries(f));
  const file = f.get("receipt");
  let key: string | null = null;
  if (file instanceof File && file.size > 0) {
    try {
      key = (await storage.save(file)).storageKey;
    } catch {
      redirect("/shelter/donations?error=file");
    }
  }
  let ok = false;
  try {
    ok = await db.$transaction(async (tx) => {
      const [a, b] = await Promise.all([
        tx.donationAllocation.aggregate({
          where: { shelterId: u.shelterId },
          _sum: { amount: true },
        }),
        tx.fundUsage.aggregate({
          where: { shelterId: u.shelterId },
          _sum: { amount: true },
        }),
      ]);
      if ((a._sum.amount || 0) - (b._sum.amount || 0) < p.amount) return false;
      const r = await tx.fundUsage.create({
        data: { ...p, receiptKey: key, shelterId: u.shelterId },
      });
      await tx.auditLog.create({
        data: {
          actorId: u.id,
          entity: "FundUsage",
          entityId: r.id,
          action: "CREATE",
        },
      });
      return true;
    });
  } finally {
    if (!ok && key) await storage.remove(key);
  }
  redirect("/shelter/donations" + (ok ? "?saved=1" : "?error=1"));
}
export async function approveMessage(f: FormData) {
  const u = await staff(),
    id = String(f.get("id"));
  await db.$transaction(async (tx) => {
    const r = await tx.donation.updateMany({
      where: { id, shelterId: u.shelterId, isPublic: true },
      data: { messageApproved: true },
    });
    if (r.count)
      await tx.auditLog.create({
        data: {
          actorId: u.id,
          entity: "Donation",
          entityId: id,
          action: "APPROVE_MESSAGE",
        },
      });
  });
  revalidatePath("/shelter/donations");
}
