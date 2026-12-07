import { it, expect } from "vitest";
import { picks } from "../../src/features/promo/picks";
it("rotates at Taipei midnight and changes the weekly film on Monday", () => {
  const at = (s: string) => picks(new Date(s)).map((x) => x.id);
  const sun = at("2026-12-06T15:59:59Z"),
    mon = at("2026-12-06T16:00:00Z"),
    tue = at("2026-12-07T16:00:00Z");
  expect(mon[0]).not.toBe(sun[0]);
  expect(mon[1]).not.toBe(sun[1]);
  expect(tue[1]).toBe(mon[1]);
  expect(new Set([...mon, ...tue])).toHaveLength(3);
});
