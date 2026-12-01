import { db } from "../src/server/db";
import { seedAftercareFaq } from "../src/lib/aftercare/seed";
import { backfillJourneys } from "../src/server/journeys";
async function main() {
  await seedAftercareFaq(db);
  await backfillJourneys();
}
main()
  .catch((e) => {
    console.error(e);
    process.exitCode = 1;
  })
  .finally(() => db.$disconnect());
