import { db } from "../src/server/db";
import { runFollowupReminders } from "../src/server/followups";
import { runJourneyReminders } from "../src/server/journeys";
async function run() {
  return (await runFollowupReminders()) + (await runJourneyReminders());
}
run()
  .then((count) => console.log("Follow-up reminders created:", count))
  .catch(() => {
    console.error("Follow-up reminders failed");
    process.exitCode = 1;
  })
  .finally(() => db.$disconnect());
