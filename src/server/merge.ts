import { db } from "./db";
import { rebuildProfile } from "./profiles";
export async function mergeAnonymous(userId: string, anonId: string) {
  await db.$transaction(async (tx) => {
    const owned = { anonId, userId: null };
    await tx.swipeEvent.updateMany({
      where: owned,
      data: { anonId: null, userId },
    });
    await tx.impression.updateMany({
      where: owned,
      data: { anonId: null, userId },
    });
    const favs = await tx.favorite.findMany({ where: owned });
    for (const f of favs)
      await tx.favorite.upsert({
        where: { userId_petId: { userId, petId: f.petId } },
        create: { userId, petId: f.petId },
        update: {},
      });
    await tx.favorite.deleteMany({ where: owned });
    await rebuildProfile(userId, tx);
  });
}
