import { it, expect } from "vitest";
import { attemptId } from "../../src/server/application-attempt";
import { trustedRun } from "../../src/server/reminder-auth";
it("keeps a draft stable and separates closed applications", () => {
  const first = attemptId("u", "p", null);
  if (!first) throw Error("missing initial attempt");
  expect(attemptId("u", "p", { id: first, status: "DRAFT" })).toBe(first);
  for (const status of ["REJECTED", "WITHDRAWN"])
    expect(attemptId("u", "p", { id: first, status })).not.toBe(first);
  expect(attemptId("u", "p", { id: first, status: "SUBMITTED" })).toBeNull();
});
it("only accepts scheduled or manual runs in the original main workflow", () => {
  const good = {
    repository_id: "1480630007",
    workflow_ref:
      "brocoli1024/langdijia/.github/workflows/reminders.yml@refs/heads/main",
    ref: "refs/heads/main",
    event_name: "schedule",
  };
  expect(trustedRun(good)).toBe(true);
  for (const diff of [
    { repository_id: "1" },
    { ref: "other" },
    { event_name: "pull_request" },
    { workflow_ref: "other" },
  ])
    expect(trustedRun({ ...good, ...diff })).toBe(false);
});
