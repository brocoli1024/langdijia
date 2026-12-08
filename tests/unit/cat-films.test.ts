import films from "../../src/features/promo/films.json";
import { existsSync } from "node:fs";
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

it("ships thirty bilingual shorts and rotates all of them", () => {
  expect(new Set(films.map((f) => f[0])).size).toBe(30);
  for (const [id, , , zh, en] of films) {
    for (const lines of [zh, en]) expect(lines.split("|")).toHaveLength(3);
    for (const ext of ["mp4", "webp", "en.vtt", "zh-TW.vtt"])
      expect(existsSync("public/videos/stories/" + id + "." + ext)).toBe(true);
  }
  const days = Array.from({ length: 210 }, (_, i) =>
    picks(new Date(Date.UTC(2026, 0, i + 1))),
  );
  for (const pair of days) expect(pair[0].id).not.toBe(pair[1].id);
  for (const i of [0, 1])
    expect(new Set(days.map((p) => p[i].id)).size).toBe(30);
});
