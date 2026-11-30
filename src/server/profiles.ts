import type { Prisma } from "@prisma/client";
import { db } from "./db";
import { item, profile } from "../lib/recommender";
import { preferenceWindows } from "./personalization";
export async function rebuildProfile(
  userId: string,
  tx: Prisma.TransactionClient = db,
) {
  const old = await tx.preferenceProfile.findUnique({ where: { userId } });
  if (old?.personalizationEnabled === false) return old;
  const windows = await preferenceWindows(userId, tx);
  const events = await tx.swipeEvent.findMany({
    where: {
      userId,
      undo: null,
      ...(windows.some((w) => !w.gte && !w.lt)
        ? {}
        : { OR: windows.map((createdAt) => ({ createdAt })) }),
      ...(old?.resetAt ? { createdAt: { gte: old.resetAt } } : {}),
    },
    include: { pet: { include: { shelter: { select: { city: true } } } } },
  });
  const items = new Map(events.map((e) => [e.petId, item(e.pet)]));
  const data = {
    weights: JSON.stringify(profile(events, items)),
    swipeCount: events.length,
  };
  return tx.preferenceProfile.upsert({
    where: { userId },
    update: data,
    create: { userId, ...data },
  });
}
