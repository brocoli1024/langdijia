import { runFollowupReminders } from "./followups";
import { runJourneyReminders } from "./journeys";

const processState = globalThis as typeof globalThis & {
  scan?: Promise<void>;
  pawmatchFollowupTimer?: NodeJS.Timeout;
};

export function scanReminders() {
  return (processState.scan ??= Promise.allSettled([
    runFollowupReminders(),
    runJourneyReminders(),
  ])
    .then((results) => {
      if (results.some((r) => r.status === "rejected"))
        throw Error("Reminder scan incomplete");
    })
    .finally(() => {
      delete processState.scan;
    }));
}
// A long-lived Next server runs this even when nobody opens the dashboard.
export function startFollowupScheduler() {
  if (processState.pawmatchFollowupTimer) return;

  async function tick() {
    try {
      await scanReminders();
    } catch {
      console.error(
        "Pet follow-up reminders will retry on the next scheduled run.",
      );
    }
  }
  processState.pawmatchFollowupTimer = setInterval(() => void tick(), 3600000);
  processState.pawmatchFollowupTimer.unref();
  void tick();
}
