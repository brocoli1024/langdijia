import { describe, expect, it } from "vitest";
import { selectMatchBatch } from "../../src/lib/matching/rotation";
import {
  classifyScoreBand,
  countByScoreBand,
  filterByScoreBand,
  parseAllRankings,
  scoreBandLabel,
  toCompactRankingSnapshots,
} from "../../src/lib/matching/score-bands";

describe("score bands classification and filtering", () => {
  it("classifies exact boundary scores and clamps invalid values", () => {
    expect(classifyScoreBand(100)).toBe("100");
    expect(classifyScoreBand(99)).toBe("90-99");
    expect(classifyScoreBand(90)).toBe("90-99");
    expect(classifyScoreBand(89)).toBe("80-89");
    expect(classifyScoreBand(80)).toBe("80-89");
    expect(classifyScoreBand(79)).toBe("70-79");
    expect(classifyScoreBand(70)).toBe("70-79");
    expect(classifyScoreBand(69)).toBe("below-70");
    expect(classifyScoreBand(0)).toBe("below-70");

    expect(classifyScoreBand(105)).toBe("100");
    expect(classifyScoreBand(-3)).toBe("below-70");
    expect(classifyScoreBand(99.4)).toBe("90-99");
    expect(classifyScoreBand(Number.NaN)).toBe("below-70");
  });

  it("counts and filters candidates across all 6 bands accurately", () => {
    const items = [
      { petId: "p1", fitScore: 100, hard: false },
      { petId: "p2", fitScore: 99, hard: false },
      { petId: "p3", fitScore: 90, hard: false },
      { petId: "p4", fitScore: 89, hard: false },
      { petId: "p5", fitScore: 80, hard: false },
      { petId: "p6", fitScore: 79, hard: false },
      { petId: "p7", fitScore: 70, hard: false },
      { petId: "p8", fitScore: 69, hard: false },
      { petId: "p9", fitScore: 40, hard: true },
    ];

    expect(countByScoreBand(items)).toEqual({
      all: 9,
      "100": 1,
      "90-99": 2,
      "80-89": 2,
      "70-79": 2,
      "below-70": 2,
    });

    expect(filterByScoreBand(items, "all").map((x) => x.petId)).toEqual(
      items.map((x) => x.petId),
    );
    expect(filterByScoreBand(items, "100").map((x) => x.petId)).toEqual(["p1"]);
    expect(filterByScoreBand(items, "90-99").map((x) => x.petId)).toEqual([
      "p2",
      "p3",
    ]);
    expect(filterByScoreBand(items, "80-89").map((x) => x.petId)).toEqual([
      "p4",
      "p5",
    ]);
    expect(filterByScoreBand(items, "70-79").map((x) => x.petId)).toEqual([
      "p6",
      "p7",
    ]);
    expect(filterByScoreBand(items, "below-70").map((x) => x.petId)).toEqual([
      "p8",
      "p9",
    ]);

    expect(filterByScoreBand([{ fitScore: 100 }], "80-89")).toEqual([]);
    expect(scoreBandLabel("all", false)).toBe("全部");
    expect(scoreBandLabel("all", true)).toBe("All");
    expect(scoreBandLabel("below-70", false)).toBe("未滿 70%");
    expect(scoreBandLabel("below-70", true)).toBe("Under 70%");
  });

  it("keeps compact snapshots minimal, overrides with top-5 batch scores, and never leaks weights", () => {
    const rawRanked = [
      {
        petId: "P1",
        fitScore: 100,
        hard: false,
        reasons: ["r1"],
        weights: { "毛色=black": 12 },
      },
      { petId: "P2", fitScore: 95, hard: false, reasons: ["r2"] },
      { petId: "P3", fitScore: 92, hard: false, reasons: ["r3"] },
      { petId: "P2", fitScore: 80, hard: false }, // duplicate ignored
      { petId: "H1", fitScore: 41, hard: true },
    ] as Parameters<typeof toCompactRankingSnapshots>[0];

    const batchRankings = [
      { petId: "P1", fitScore: 98 },
      { petId: "P3", fitScore: 99 },
    ];

    const snapshot = toCompactRankingSnapshots(rawRanked, batchRankings);
    expect(snapshot).toEqual([
      { petId: "P3", fitScore: 99, hard: false },
      { petId: "P1", fitScore: 98, hard: false },
      { petId: "P2", fitScore: 95, hard: false },
      { petId: "H1", fitScore: 41, hard: true },
    ]);
    for (const entry of snapshot) {
      expect(Object.keys(entry).sort()).toEqual([
        "fitScore",
        "hard",
        "petId",
      ]);
    }
  });

  it("parses valid allRankings snapshots and returns null for legacy records", () => {
    expect(parseAllRankings(null)).toBeNull();
    expect(parseAllRankings("not-json")).toBeNull();
    expect(
      parseAllRankings(JSON.stringify({ provider: "rules", rankings: [] })),
    ).toBeNull();
    expect(
      parseAllRankings(JSON.stringify({ allRankings: "invalid" })),
    ).toBeNull();
    expect(
      parseAllRankings(JSON.stringify({ allRankings: [{ petId: "" }] })),
    ).toBeNull();
    expect(parseAllRankings(JSON.stringify({ allRankings: [] }))).toEqual([]);

    const parsed = parseAllRankings(
      JSON.stringify({
        allRankings: [
          { petId: "b", fitScore: 85, hard: false, weights: { secret: 9 } },
          { petId: "a", fitScore: 100, hard: false },
          { petId: "c", fitScore: 40, hard: true },
          { petId: "a", fitScore: 50, hard: false }, // duplicate ignored
        ],
      }),
    );
    expect(parsed).toEqual([
      { petId: "a", fitScore: 100, hard: false },
      { petId: "b", fitScore: 85, hard: false },
      { petId: "c", fitScore: 40, hard: true },
    ]);
    expect(parsed?.every((x) => !("weights" in x))).toBe(true);
  });

  it("preserves non-100 candidates in allRankings even when first-run top 5 are all 100%", () => {
    const mk = (id: string, fitScore: number, hard = false) => ({
      petId: id,
      fitScore,
      hard,
      reasons: [],
      cautions: [],
      firstWeekTips: [],
    });
    const ranked = [
      mk("P1", 100),
      mk("P2", 100),
      mk("P3", 100),
      mk("P4", 100),
      mk("P5", 100),
      mk("P6", 100),
      mk("Q7", 95),
      mk("R8", 82),
      mk("S9", 74),
      mk("H1", 40, true),
    ];

    const first = selectMatchBatch(ranked, { limit: 5, isRerun: false });
    expect(first.selected.map((x) => x.petId)).toEqual([
      "P1",
      "P2",
      "P3",
      "P4",
      "P5",
    ]);
    expect(first.selected.every((x) => x.fitScore === 100)).toBe(true);

    const snapshot = toCompactRankingSnapshots(ranked, first.selected);
    expect(countByScoreBand(snapshot)).toEqual({
      all: 10,
      "100": 6,
      "90-99": 1,
      "80-89": 1,
      "70-79": 1,
      "below-70": 1,
    });
    expect(filterByScoreBand(snapshot, "90-99").map((x) => x.petId)).toEqual([
      "Q7",
    ]);
    expect(filterByScoreBand(snapshot, "below-70")).toEqual([
      { petId: "H1", fitScore: 40, hard: true },
    ]);
  });
});
