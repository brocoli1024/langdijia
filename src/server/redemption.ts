"use server";
import { z } from "zod";
import { staff } from "./staff";
import { db } from "./db";
import { revalidatePath } from "next/cache";
export async function redeem(f: FormData) {
  const u = await staff();
  const p = z
    .object({
      petId: z.string().min(1),
      meals: z.coerce.number().int().min(1).max(10000),
    })
    .parse(Object.fromEntries(f));
  await db.$transaction(async (tx) => {
    const flag = await tx.featureFlag.findUnique({
      where: { key: "SPONSOR_REDEMPTION_ENABLED" },
    });
    if ((flag?.value || process.env.SPONSOR_REDEMPTION_ENABLED) !== "true")
      throw Error("贊助兌現未開放");
    if (
      !(await tx.pet.count({ where: { id: p.petId, shelterId: u.shelterId } }))
    )
      throw Error("找不到毛孩");
    const sum = await tx.pointLedger.aggregate({
      where: { petId: p.petId },
      _sum: { delta: true },
    });
    const previous = await tx.auditLog.findMany({
      where: { entity: "Pet", entityId: p.petId, action: "SPONSOR_REDEMPTION" },
    });
    const paid = previous.reduce(
      (a, l) => a + Number(JSON.parse(l.meta).meals || 0),
      0,
    );
    if (
      paid + p.meals >
      Math.floor(
        (sum._sum.delta || 0) /
          (Number(process.env.KIBBLE_POINTS_PER_MEAL) || 100),
      )
    )
      throw Error("可登記餐數不足");
    await tx.auditLog.create({
      data: {
        actorId: u.id,
        entity: "Pet",
        entityId: p.petId,
        action: "SPONSOR_REDEMPTION",
        meta: JSON.stringify({ meals: p.meals }),
      },
    });
  });
  revalidatePath("/shelter");
}
