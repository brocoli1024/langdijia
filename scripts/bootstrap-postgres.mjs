import { DatabaseSync } from "node:sqlite";
import { Prisma, PrismaClient } from "@prisma/client";

// Only the clean image's demo fixture is read. Never reset a hosted database.
const db = new PrismaClient();
const tables = [
  "Shelter",
  "Pet",
  "User",
  "SwipeEvent",
  "PetSimilarity",
  "PreferenceProfile",
  "AdoptionApplication",
  "AuditLog",
  "AdoptionFollowup",
  "AdoptionJourney",
  "JourneyTask",
  "QuizQuestion",
  "Task",
  "Badge",
  "FaqItem",
  "SupplyNeed",
];
try {
  await db.$transaction(
    async (tx) => {
      await tx.$executeRaw`LOCK TABLE "User" IN SHARE ROW EXCLUSIVE MODE`;
      if (await tx.user.findFirst({ select: { id: true } })) return;
      if ((await tx.shelter.count()) || (await tx.pet.count())) {
        throw new Error("Refusing to initialize an existing database");
      }
      const fixture = new DatabaseSync("prisma/pawmatch.db", {
        readOnly: true,
      });
      try {
        if (
          fixture
            .prepare('SELECT 1 FROM "User" WHERE NOT "isDemo" LIMIT 1')
            .get()
        ) {
          throw new Error("Expected a clean demo fixture");
        }
        for (const name of tables) {
          const model = Prisma.dmmf.datamodel.models.find(
            (m) => m.name === name,
          );
          const fields = model.fields.filter((f) =>
            ["DateTime", "Boolean"].includes(f.type),
          );
          const delegate = tx[name[0].toLowerCase() + name.slice(1)];
          const rows = fixture.prepare(`SELECT * FROM "${name}"`).all();
          for (const row of rows) {
            for (const { name: key, type } of fields) {
              if (row[key] != null)
                row[key] =
                  type === "DateTime" ? new Date(row[key]) : Boolean(row[key]);
            }
          }
          for (let i = 0; i < rows.length; i += 750) {
            await delegate.createMany({ data: rows.slice(i, i + 750) });
          }
        }
      } finally {
        fixture.close();
      }
    },
    { timeout: 180000 },
  );
} finally {
  await db.$disconnect();
}
