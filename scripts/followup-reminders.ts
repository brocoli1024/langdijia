import { db } from "../src/server/db";
import { runFollowupReminders } from "../src/server/followups";
runFollowupReminders()
  .then((count) => console.log("Follow-up reminders created:", count))
  .catch(() => {
    console.error("Follow-up reminders failed");
    process.exitCode = 1;
  })
  .finally(() => db.$disconnect());
