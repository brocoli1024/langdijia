"use server";
import { savePledge } from "@/server/pledge";
import { z } from "zod";
import { randomUUID } from "node:crypto";
import { db } from "@/server/db";
import { currentUser } from "@/server/session";
import { allow } from "@/server/rate";
import { redirect } from "next/navigation";
import { cookies } from "next/headers";
import { settle, paymentEvent } from "@/server/payment";
export async function pledge(f: FormData) {
  const u = await currentUser(),
    jar = await cookies();
  const input = z
    .object({
      target: z.string().max(150),
      amount: z.coerce.number().int().min(50).max(50000),
      purpose: z.string().max(40),
      donorName: z.string().trim().max(50),
      message: z.string().trim().max(240),
    })
    .safeParse(Object.fromEntries(f));
  if (!input.success || !allow("donate-total", 300))
    redirect("/donate?error=1");
  const d = input.data;
  const [kind, id] = d.target.split(":");
  let shelterId: string | null = null,
    petId: string | null = null;
  if (kind === "PET") {
    const pet = await db.pet.findUnique({ where: { id: id || "" } });
    if (!pet) redirect("/donate?error=1");
    shelterId = pet.shelterId;
    petId = pet.id;
  } else if (kind === "SHELTER") {
    const s = await db.shelter.findUnique({ where: { id: id || "" } });
    if (!s) redirect("/donate?error=1");
    shelterId = s.id;
  } else if (kind !== "GENERAL") redirect("/donate?error=1");
  const ref = randomUUID(),
    pub = f.has("public"),
    anon = !pub || f.has("anonymous");
  let visitor = jar.get("paw_donor")?.value;
  if (!visitor || !z.uuid().safeParse(visitor).success) {
    visitor = randomUUID();
    jar.set("paw_donor", visitor, {
      httpOnly: true,
      sameSite: "lax",
      maxAge: 2592000,
    });
  }
  if (!allow("donate:" + (u?.id || visitor), 20)) redirect("/donate?error=1");
  const saved = await savePledge(
    {
      type: kind,
      shelterId,
      petId,
      amount: d.amount,
      purpose: d.purpose,
      userId: u?.id,
      providerRef: ref,
      donorName: anon ? null : d.donorName,
      isPublic: pub,
      isAnonymous: anon,
      message: pub && !anon ? d.message : null,
      recurring: f.has("recurring"),
    },
    visitor,
  );
  if (!saved) redirect("/donate?error=1");
  jar.set("paw_payment", ref, {
    httpOnly: true,
    sameSite: "lax",
    maxAge: 1800,
  });
  redirect("/donate/pay");
}
export async function checkout(f: FormData) {
  const ref = (await cookies()).get("paw_payment")?.value;
  const event = paymentEvent.safeParse({
    providerRef: ref,
    outcome: f.get("outcome"),
  });
  if (!event.success) redirect("/donate");
  const id = await settle(event.data);
  redirect("/donate/thanks/" + id);
}
