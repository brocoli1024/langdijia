import { db } from "../src/server/db";
import { similarities } from "../src/lib/recommender";
async function main() {
  const events = await db.swipeEvent.findMany({
    where: { userId: { not: null }, undo: null },
    select: { userId: true, petId: true, action: true },
  });
  const rows = Array.from(similarities(events)).flatMap(([petId, row]) =>
    Array.from(row, ([otherPetId, score]) => ({ petId, otherPetId, score })),
  );
  await db.$transaction(
    async (tx) => {
      await tx.petSimilarity.deleteMany();
      for (let i = 0; i < rows.length; i += 600)
        await tx.petSimilarity.createMany({ data: rows.slice(i, i + 600) });
    },
    { timeout: 120000 },
  );
  console.log("Similarity pairs:", rows.length);
}
main()
  .catch((e) => {
    console.error(e);
    process.exitCode = 1;
  })
  .finally(() => db.$disconnect());
