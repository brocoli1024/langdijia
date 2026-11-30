import { createHash } from "node:crypto";
import { db } from "./db";
import { dayStart } from "@/lib/points";
import type { Prisma } from "@prisma/client";

export async function savePledge(
  data: Prisma.DonationUncheckedCreateInput,
  visitorId: string,
) {
  const actorKey = createHash("sha256")
    .update(data.userId || visitorId)
    .digest("hex");
  const now = new Date(),
    start = dayStart(now);
  return db.$transaction(async (tx) => {
    const previous = await tx.auditLog.findMany({
      where: {
        entity: "PledgeLimit",
        entityId: actorKey,
        createdAt: { gte: start },
      },
      select: { action: true, createdAt: true },
    });
    const ids = previous.map((p) => p.action);
    const sum = await tx.donation.aggregate({
      where: { id: { in: ids }, status: { in: ["PAID", "PENDING"] } },
      _sum: { amount: true },
    });
    if ((sum._sum.amount || 0) + data.amount > 100000) return false;
    const small =
      previous.filter((p) => now.getTime() - p.createdAt.getTime() < 600000)
        .length >= 4 && data.amount <= 100;
    const donation = await tx.donation.create({
      data: { ...data, suspicious: small },
    });
    await tx.auditLog.create({
      data: {
        actorId: data.userId,
        entity: "PledgeLimit",
        entityId: actorKey,
        action: donation.id,
      },
    });
    return true;
  });
}
