export async function register() {
  if (
    process.env.NEXT_RUNTIME === "nodejs" &&
    process.env.NEXT_PHASE !== "phase-production-build" &&
    process.env.FOLLOWUP_SCHEDULER_ENABLED !== "false"
  ) {
    const { startFollowupScheduler } =
      await import("./server/followup-scheduler");
    startFollowupScheduler();
  }
}
