import { runFollowupReminders } from "./followups";
import { runJourneyReminders } from "./journeys";

const processState = globalThis as typeof globalThis & {
  pawmatchFollowupTimer?: NodeJS.Timeout;
};

// A long-lived Next server runs this even when nobody opens the dashboard.
export function startFollowupScheduler() {
  if (processState.pawmatchFollowupTimer) return;
  let running = false;
  async function tick() {
    if (running) return;
    running = true;
    try {
      await runFollowupReminders();
      await runJourneyReminders();
    } catch {
      console.error(
        "Pet follow-up reminders will retry on the next scheduled run.",
      );
    } finally {
      running = false;
    }
  }
  processState.pawmatchFollowupTimer = setInterval(() => void tick(), 3600000);
  processState.pawmatchFollowupTimer.unref();
  void tick();
}
