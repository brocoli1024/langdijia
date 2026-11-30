import { describe, it, expect } from "vitest";
import {
  ageGroup,
  item,
  decay,
  profile,
  strength,
  cfWeight,
  popularity,
  explorationRate,
  similarities,
  rank,
  content,
  type Item,
} from "../../src/lib/recommender";
const p = {
  id: "a",
  species: "CAT",
  breed: "米克斯",
  breedGroup: "家貓",
  coatColors: '["黑色"]',
  coatPattern: "單色",
  coatLength: "短毛",
  size: "S",
  ageMonths: 90,
  sex: "F",
  energy: 2,
  friendliness: 4,
  specialNeeds: true,
  arrivedAt: new Date(0),
  shelter: { city: "台北市" },
};
describe("recommendation", () => {
  it("encodes age boundaries and caps welfare boosts", () => {
    expect([5, 6, 23, 24, 83, 84].map(ageGroup)).toEqual([
      "幼年",
      "青年",
      "青年",
      "成年",
      "成年",
      "熟齡",
    ]);
    expect(item(p, 100 * 86400000).welfare).toBe(0.15);
    expect(item(p).tokens).toContain("毛色=黑色");
  });
  it("decays evidence and smooths sparse observations", () => {
    expect(decay(30)).toBe(0.5);
    expect(decay(-2)).toBe(1);
    expect(
      ["LIKE", "SUPERLIKE", "PASS", "PASS"].map((a, i) =>
        strength(a, i === 3 ? 4000 : 200),
      ),
    ).toEqual([1, 2, -0.4, -0.1]);
    const a = item(p),
      w = profile(
        [{ petId: "a", action: "LIKE", dwellMs: 1000, createdAt: new Date(0) }],
        new Map([["a", a]]),
        30 * 86400000,
      );
    expect(w["品種=米克斯"]).toBe(0.5);
    expect(content(a.tokens, w)).toBeGreaterThan(0.5);
    expect(content(a.tokens, w)).toBeLessThan(0.6);
    expect(content([], {})).toBe(0);
  });
  it("increases collaborative influence and reserves exploration", () => {
    expect(cfWeight(0)).toBe(0);
    expect(cfWeight(15)).toBe(0.2);
    expect(cfWeight(31)).toBe(0.4);
    expect(explorationRate(0)).toBe(0.2);
    expect(explorationRate(500)).toBeCloseTo(0.15);
    expect(popularity(0, 0)).toBe(0.5);
  });
  it("computes symmetric unique-user cosine interactions", () => {
    const events = [
      ["x", "a"],
      ["x", "b"],
      ["x", "b"],
      ["y", "b"],
    ].map(([userId, petId]) => ({ userId, petId, action: "LIKE" }));
    const cf = similarities([
      ...events,
      { userId: "z", petId: "a", action: "PASS" },
    ]);
    expect(cf.get("a")?.get("b")).toBeCloseTo(1 / Math.sqrt(2));
    expect(cf.get("b")?.get("a")).toBe(cf.get("a")?.get("b"));
  });
  it("serves two exploration slots and avoids five identical groups when alternatives remain", () => {
    const make = (id: string, family: string): Item => ({
      id,
      tokens: [family, "共同"],
      family,
      welfare: 0,
    });
    const pets = Array.from({ length: 18 }, (_, i) =>
      make(String(i), i < 13 ? "A" : "B"),
    );
    const results = rank(
      pets,
      { A: 12 },
      10,
      [],
      new Map(),
      new Map(),
      10,
      () => 0.1,
    );
    expect(results.filter((r) => r.strategy === "explore")).toHaveLength(2);
    expect(new Set(results.map((r) => r.item.id)).size).toBe(10);
    for (let i = 4; i < results.length; i++)
      expect(
        new Set(results.slice(i - 4, i + 1).map((x) => x.item.family)).size,
      ).toBeGreaterThan(1);
  });
});
