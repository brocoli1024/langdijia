import { createHmac, timingSafeEqual, randomUUID } from "node:crypto";
import { db } from "./db";
import { secret } from "./secrets";
import { z } from "zod";
import { splitAmount, reallocateDonation } from "@/lib/donation";
export interface PaymentProvider {
  signature(body: string): string;
  verify(body: string, sig: string): boolean;
}
export const mockPayment: PaymentProvider = {
  signature: (body) =>
    createHmac("sha256", secret("MOCK_PAYMENT_KEY")).update(body).digest("hex"),
  verify(body, sig) {
    return (
      /^[0-9a-f]{64}$/.test(sig) &&
      timingSafeEqual(
        Buffer.from(sig, "hex"),
        Buffer.from(this.signature(body), "hex"),
      )
    );
  },
};
export const paymentEvent = z.object({
  providerRef: z.string().uuid(),
  outcome: z.enum(["PAID", "FAILED", "CANCELLED"]),
});
export async function settle(event: z.infer<typeof paymentEvent>) {
  return db.$transaction(async (tx) => {
    const d = await tx.donation.findUniqueOrThrow({
      where: { providerRef: event.providerRef },
      include: { pet: true },
    });
    if (d.status !== "PENDING") return d.id;
    const paid = event.outcome === "PAID",
      shift = d.pet && reallocateDonation(d.pet.status);
    const update = await tx.donation.updateMany({
      where: { id: d.id, status: "PENDING" },
      data: {
        status: event.outcome,
        receiptNo: paid ? "PM-" + randomUUID().slice(0, 12) : null,
        ...(shift && paid ? { type: "SHELTER", petId: null } : {}),
      },
    });
    if (!update.count) return d.id;
    if (paid) {
      const shares = d.shelterId
        ? [{ shelterId: d.shelterId, amount: d.amount }]
        : splitAmount(
            d.amount,
            (
              await tx.shelter.findMany({
                select: {
                  id: true,
                  _count: {
                    select: {
                      pets: {
                        where: {
                          status: { in: ["AVAILABLE", "PENDING", "HOLD"] },
                        },
                      },
                    },
                  },
                },
              })
            ).map((g) => ({ id: g.id, count: g._count.pets })),
          );
      await tx.donationAllocation.createMany({
        data: shares.map((s) => ({
          ...s,
          donationId: d.id,
          petId: shift ? null : d.petId,
        })),
      });
      if (shift && d.userId)
        await tx.notification.create({
          data: {
            userId: d.userId,
            title: "捐款轉撥",
            message: "指定毛孩已離所，款項已轉入原收容所動物基金。",
          },
        });
    }
    await tx.auditLog.create({
      data: {
        actorId: d.userId,
        entity: "Donation",
        entityId: d.id,
        action: shift && paid ? "REALLOCATED" : event.outcome,
      },
    });
    return d.id;
  });
}
