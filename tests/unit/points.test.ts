import { expect, it } from "vitest";
import {
  dayKey,
  dayStart,
  availableReward,
  streak,
  verifyGame,
  deck,
  badges,
} from "@/lib/points";
it("uses Taipei midnight and handles missing days", () => {
  expect(dayKey(new Date("2026-02-01T16:00Z"))).toBe("2026-02-02");
  expect(dayStart(new Date("2026-02-01T16:00Z")).toISOString()).toBe(
    "2026-02-01T16:00:00.000Z",
  );
  expect(streak(["2026-02-01", "2026-02-03"], "2026-02-03")).toBe(1);
  expect(availableReward(30, 190, 200)).toBe(10);
  expect(badges(7, 7, 1000)).toContain("streak_7");
});
it("replays matches and rejects impossibly fast flips", () => {
  const d = deck("s", 3),
    events = d
      .map((v, i) => ({ v, i }))
      .sort((a, b) => a.v - b.v)
      .map(({ i }, j) => ({ at: 150 * j, v: i }));
  expect(verifyGame("memory-3", "s", events, 3000).reward).toBe(30);
  expect(
    verifyGame(
      "memory-3",
      "s",
      events.map((e) => ({ ...e, at: 0 })),
      3000,
    ).valid,
  ).toBe(false);
  expect(verifyGame("catch", "s", [], 400).valid).toBe(false);
  expect(verifyGame("catch", "s", [], 60000).valid).toBe(true);
});
