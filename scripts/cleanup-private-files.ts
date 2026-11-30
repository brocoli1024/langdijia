import { clearPrivateFiles } from "../src/server/cleanup";
import { db } from "../src/server/db";
async function drain() {
  while ((await clearPrivateFiles()) === 100) continue;
}
drain()
  .catch(() => {
    process.exitCode = 1;
    console.error("Private file cleanup remains pending");
  })
  .finally(() => db.$disconnect());
