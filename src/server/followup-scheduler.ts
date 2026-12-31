import { runFollowupReminders } from "./followups";
import { runJourneyReminders } from "./journeys";
import { processApplicationEmailQueue } from "./adoption/application-email-queue";
import { db } from "./db";

export const FOLLOWUP_SCAN_INTERVAL_MS = 3_600_000;
export const APPLICATION_EMAIL_QUEUE_INTERVAL_MS = 60_000;

const processState = globalThis as typeof globalThis & {
  scan?: Promise<void>;
  emailQueueScan?: Promise<void>;
  pawmatchFollowupTimer?: NodeJS.Timeout;
  pawmatchApplicationEmailTimer?: NodeJS.Timeout;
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

export function scanApplicationEmailQueue() {
  return (processState.emailQueueScan ??= processApplicationEmailQueue(db)
    .then(() => undefined)
    .finally(() => {
      delete processState.emailQueueScan;
    }));
}

// A long-lived Next server runs both timers even when nobody opens the dashboard.
export function startFollowupScheduler() {
  if (!processState.pawmatchFollowupTimer) {
    const tickFollowups = async () => {
      try {
        await scanReminders();
      } catch {
        console.error(
          "Pet follow-up reminders will retry on the next scheduled run.",
        );
      }
    };
    processState.pawmatchFollowupTimer = setInterval(
      () => void tickFollowups(),
      FOLLOWUP_SCAN_INTERVAL_MS,
    );
    processState.pawmatchFollowupTimer.unref();
    void tickFollowups();
  }

  if (!processState.pawmatchApplicationEmailTimer) {
    const tickEmailQueue = async () => {
      try {
        await scanApplicationEmailQueue();
      } catch {
        console.error(
          "Application email queue will retry on the next scheduled run.",
        );
      }
    };
    processState.pawmatchApplicationEmailTimer = setInterval(
      () => void tickEmailQueue(),
      APPLICATION_EMAIL_QUEUE_INTERVAL_MS,
    );
    processState.pawmatchApplicationEmailTimer.unref();
    void tickEmailQueue();
  }
}
