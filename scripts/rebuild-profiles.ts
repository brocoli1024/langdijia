import { db } from "../src/server/db";
import { rebuildProfile } from "../src/server/profiles";
async function main() {
  const users = await db.user.findMany({
    where: { swipes: { some: {} } },
    select: { id: true },
  });
  for (const u of users) await rebuildProfile(u.id);
  console.log("Profiles rebuilt:", users.length);
}
main()
  .catch((e) => {
    console.error(e);
    process.exitCode = 1;
  })
  .finally(() => db.$disconnect());
