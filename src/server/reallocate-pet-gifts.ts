import type { Prisma } from "@prisma/client";
export async function reallocatePetGifts(
  tx: Prisma.TransactionClient,
  petId: string,
  shelterId: string,
  actorId: string,
) {
  const gifts = await tx.donation.findMany({
    where: { petId, status: "PAID", shelterId },
  });
  for (const gift of gifts) {
    await tx.donation.update({
      where: { id: gift.id },
      data: { petId: null, type: "SHELTER" },
    });
    await tx.donationAllocation.updateMany({
      where: { donationId: gift.id },
      data: { petId: null },
    });
    await tx.auditLog.create({
      data: {
        actorId,
        action: "REALLOCATED",
        entity: "Donation",
        entityId: gift.id,
        meta: JSON.stringify({ petId, shelterId }),
      },
    });
    if (gift.userId)
      await tx.notification.create({
        data: {
          userId: gift.userId,
          title: "捐款轉撥 · Donation reallocated",
          message:
            "指定毛孩已離所，模擬款項轉入原收容所基金。 The mock gift now supports the same shelter’s animal fund.",
        },
      });
  }
}
