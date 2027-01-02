import { describe, it, expect, vi } from "vitest";
import { scale } from "../../src/features/forms/fields";
import { lifestyleGroups } from "../../src/features/forms/lifestyle";
import {
  MATCH_DRAFT_VERSION,
  buildLifestyleSubmission,
  clearMatchDraft,
  mergeInitialLifestyleAnswers,
  readMatchDraft,
  writeMatchDraft,
} from "../../src/lib/matching/answers";
import { rankPets, type Candidate } from "../../src/lib/matching/engine";
import {
  parseRotationMeta,
  selectMatchBatch,
} from "../../src/lib/matching/rotation";
import { anonymousSummary, explainMatches } from "../../src/server/ai/matching";
import { matchPrompt } from "../../src/server/ai/prompts/matching";
const baseline: Candidate = {
  id: "A",
  status: "AVAILABLE",
  species: "CAT",
  size: "S",
  breed: "Mix",
  coatColors: "[]",
  energy: 1,
  independence: 5,
  noise: 1,
  friendliness: 5,
  grooming: 1,
  trainability: 5,
  specialNeeds: false,
};
const pets = [
  baseline,
  { ...baseline, id: "B" },
  { ...baseline, id: "C", species: "DOG", size: "S", energy: 2 },
  { ...baseline, id: "D", species: "DOG", size: "L", energy: 5, grooming: 5 },
  { ...baseline, id: "E", status: "ADOPTED" },
];
it("ranks available pets deterministically and downranks large energetic dogs for small low-time homes", () => {
  const a = { hours: "0", area: "0", experience: "0" };
  const result = rankPets(a, pets);
  expect(result).toEqual(rankPets(a, [...pets].reverse()));
  expect(result.slice(0, 3).map((p) => p.petId)).toEqual(["A", "B", "C"]);
  expect(result).toHaveLength(4);
});
it("explains severe allergy with children", () => {
  const p = rankPets({ kids: "1", allergy: "2" }, pets, {}, "en").find(
    (p) => p.petId === "D",
  )!;
  expect(p.hard).toBe(true);
  expect(p.cautions.join(" ")).toMatch(/allergies/);
});
it("strips identity and rejects polluted values before sending anything", () => {
  expect(
    anonymousSummary({
      hours: "2",
      name: "Example",
      email: "private@example.com",
      address: "123 Main St",
      phone: "123456789",
      area: "test@example.com",
      kids: "9",
    }),
  ).toEqual({ hours: 2 });
  expect(matchPrompt).toContain("Return ONLY valid JSON");
  expect(matchPrompt).toContain(
    "rankings ([{petId, fitScore, reasons, cautions, firstWeekTips}])",
  );
  expect(matchPrompt).toContain("speciesAdvice");
  expect(matchPrompt).toContain("overallSummary");
  expect(matchPrompt).toContain(
    "Never invent traits, history, or medical facts",
  );
  expect(matchPrompt).toContain(
    "Never diagnose health or behavioral disorders",
  );
  expect(matchPrompt).toContain(
    "Never guarantee or make an adoption approval decision",
  );
  expect(matchPrompt).toContain("human shelter staff make the final decision");
  expect(matchPrompt).toContain(
    "never raise a hard-flagged candidate above its supplied fitScore",
  );
  expect(matchPrompt).toContain("within +/-10 points");
  expect(matchPrompt).toContain("Respond strictly in the requested language");
});
it("retries invalid JSON and rejects foreign candidates", async () => {
  const explain = vi
    .fn()
    .mockRejectedValueOnce(Error("bad JSON"))
    .mockResolvedValue({
      rankings: [
        {
          petId: "FAKE",
          fitScore: 91,
          reasons: ["reason"],
          cautions: [],
          firstWeekTips: ["tip"],
        },
      ],
      speciesAdvice: "Care",
      overallSummary: "Summary",
    });
  const r = await explainMatches({}, rankPets({}, pets), "en", { explain });
  expect(r.provider).toBe("rules");
  expect(explain).toHaveBeenCalledTimes(2);
});
it("clamps provider changes and preserves hard penalties", async () => {
  const ranked = rankPets({ allergy: "2" }, pets);
  const result = await explainMatches({}, ranked, "en", {
    explain: async () => ({
      rankings: ranked.map((r) => ({ ...r, fitScore: 100 })),
      speciesAdvice: "Care",
      overallSummary: "Summary",
    }),
  });
  expect(result.provider).toBe("llm");
  expect(result.rankings.find((p) => p.petId === "D")!.fitScore).toBe(
    ranked.find((p) => p.petId === "D")!.fitScore,
  );
});

it("uses the swipe profile’s breed and color tokens only for a capped appearance bonus", () => {
  const pet = { ...baseline, energy: 4, coatColors: '["black"]' };
  const prefs = { "品種=Mix": 1, "毛色=black": 20 };
  const base = rankPets({ appearance: "0", play: "0" }, [pet], prefs)[0];
  const adjusted = rankPets({ appearance: "1", play: "0" }, [pet], prefs)[0];
  expect(adjusted.fitScore - base.fitScore).toBe(3);
});

describe("AC1 quantified lifestyle tolerance scales", () => {
  const findField = (key: string) =>
    lifestyleGroups.flatMap((g) => g.fields).find((f) => f.key === key)!;

  it("quantifies patience, noise, and shed with 5 non-overlapping tiers while preserving other scales", () => {
    const patience = findField("patience");
    const noise = findField("noise");
    const shed = findField("shed");

    expect(patience.values).toHaveLength(5);
    expect(noise.values).toHaveLength(5);
    expect(shed.values).toHaveLength(5);

    const parseRange = (label: string): [number, number] => {
      const lt = /少於\s*(\d+)/.exec(label);
      if (lt) {
        return [0, Number(lt[1]) - 1];
      }
      const between = /(\d+)\s*[–-]\s*(\d+)/.exec(label);
      if (between) {
        return [Number(between[1]), Number(between[2])];
      }
      const gte = /(\d+)\s*(?:分鐘|次)\s*以上/.exec(label);
      if (gte) {
        return [Number(gte[1]), Number.POSITIVE_INFINITY];
      }
      const exact = /(\d+)\s*次/.exec(label);
      if (exact) {
        const n = Number(exact[1]);
        return [n, n];
      }
      throw new Error(`Unparseable tier label: ${label}`);
    };

    for (const [field, unit] of [
      [patience, "分鐘"],
      [noise, "分鐘"],
      [shed, "次"],
    ] as const) {
      const ranges = field.values!.map(([zh, en]) => {
        expect(zh).toContain(unit);
        expect(en.length).toBeGreaterThan(0);
        return parseRange(zh);
      });
      for (let i = 1; i < ranges.length; i++) {
        expect(ranges[i][0]).toBeGreaterThan(ranges[i - 1][1]);
      }
    }

    // Shared 1..5 scale and other lifestyle options remain unchanged.
    expect(scale.map(([zh]) => zh)).toEqual(["1", "2", "3", "4", "5"]);
    expect(findField("hours").values).toHaveLength(3);
    expect(findField("play").values).toHaveLength(3);
    expect(findField("area").values).toHaveLength(3);
    expect(findField("groom").values).toHaveLength(3);
    expect(findField("money").values).toHaveLength(3);
  });

  it("uses bilingual lifestyle time strings for user patience and noise reasons while keeping pet /5 ratings", () => {
    const pet: Candidate = {
      ...baseline,
      id: "ac1-pet",
      size: "L",
      energy: 1,
      independence: 1,
      noise: 1,
      friendliness: 3,
      grooming: 5,
      trainability: 5,
    };
    const answers = {
      hours: "2",
      play: "2",
      area: "0",
      experience: "1",
      allergy: "0",
      groom: "0",
      patience: "4",
      noise: "3",
      kids: "0",
      other: "0",
    };

    const zhReasons = rankPets(answers, [pet], {}, "zh-TW")[0].reasons.join(
      "\n",
    );
    expect(zhReasons).toContain("聲量 1/5");
    expect(zhReasons).toContain("噪音容忍度（每日累計 30–59 分鐘）");
    expect(zhReasons).not.toContain("噪音容忍度 4/5");
    expect(zhReasons).toContain("可訓練度 5/5");
    expect(zhReasons).toContain("訓練耐心（每日 60 分鐘以上）");
    expect(zhReasons).not.toContain("訓練耐心 5/5");

    const enReasons = rankPets(answers, [pet], {}, "en")[0].reasons.join("\n");
    expect(enReasons).toContain("Noise 1/5");
    expect(enReasons).toContain("noise tolerance (30–59 min/day total)");
    expect(enReasons).not.toContain("noise tolerance (4/5)");
    expect(enReasons).toContain("Trainability 5/5");
    expect(enReasons).toContain("patience (60+ min/day)");
    expect(enReasons).not.toContain("patience (5/5)");
  });
});

describe("AC2 lifestyle answer preservation and isolated browser drafts", () => {
  const createMemoryStorage = () => {
    const map = new Map<string, string>();
    return {
      getItem: (k: string) => map.get(k) ?? null,
      setItem: (k: string, v: string) => {
        map.set(k, v);
      },
      removeItem: (k: string) => {
        map.delete(k);
      },
    };
  };

  it("backfills missing legacy keys from shared while preserving explicit values, zeros, checkboxes, and cleared fields", () => {
    const shared = {
      hours: "2",
      trips: "2",
      quiet: "1",
      kids: "1",
      noise: "4",
    };
    const previous = {
      hours: "0",
      trips: "",
      play: "1",
      area: "1",
      experience: "0",
      allergy: "0",
      careCheckup: "1",
      skill1: "0",
      appearance: "0",
    };

    const mergedPrev = mergeInitialLifestyleAnswers(shared, previous, null);
    expect(mergedPrev).toEqual({
      ...shared,
      ...previous,
    });
    expect(mergedPrev.hours).toBe("0");
    expect(mergedPrev.trips).toBe("");
    expect(mergedPrev.careCheckup).toBe("1");
    expect(mergedPrev.skill1).toBe("0");
    expect(mergedPrev.appearance).toBe("0");
    expect(mergedPrev.kids).toBe("1");
    expect(mergedPrev.noise).toBe("4");

    // A new submission explicitly saves unfilled selects as "" so shared cannot backfill them.
    const submitted = buildLifestyleSubmission(previous);
    const mergedSubmitted = mergeInitialLifestyleAnswers(
      shared,
      submitted,
      null,
    );
    expect(mergedSubmitted.hours).toBe("0");
    expect(mergedSubmitted.trips).toBe("");
    expect(mergedSubmitted.kids).toBe("");
    expect(mergedSubmitted.noise).toBe("");
    expect(mergedSubmitted.quiet).toBe("");

    const fromMatch = {
      hours: "1",
      trips: "0",
      play: "2",
      area: "2",
      experience: "1",
      allergy: "0",
      appearance: "0",
    };
    expect(mergeInitialLifestyleAnswers(shared, previous, fromMatch)).toEqual(
      fromMatch,
    );
    expect(mergeInitialLifestyleAnswers(shared, null, null)).toEqual(shared);
  });

  it("builds submissions preserving zeros, checkboxes, and unfilled or cleared selects", () => {
    const payload = buildLifestyleSubmission({
      hours: "0",
      play: "1",
      area: "0",
      experience: "0",
      allergy: "0",
      trips: "",
      careCheckup: "1",
      skill1: "0",
      appearance: "0",
      skill0: "1",
    });
    expect(payload.hours).toBe("0");
    expect(payload.trips).toBe("");
    expect(payload.work).toBe("");
    expect(payload.noise).toBe("");
    expect(payload.kids).toBe("");
    expect(payload.careCheckup).toBe("1");
    expect(payload.skill1).toBe("0");
    expect(payload.skill2).toBe("0");
    expect(payload.appearance).toBe("0");
    expect("skill0" in payload).toBe(false);
  });

  it("isolates drafts by user and source, rejects stale/invalid drafts, and handles disabled storage", () => {
    const storage = createMemoryStorage();
    const now = 1_700_000_000_000;
    const draftA = {
      version: MATCH_DRAFT_VERSION,
      userId: "user-a",
      sourceKey: "latest:m1:v1",
      answers: {
        hours: "0",
        trips: "",
        careCheckup: "1",
        skill1: "0",
        appearance: "0",
      },
      ignorePreferences: true,
      step: 2,
      updatedAt: now,
    };

    expect(writeMatchDraft(storage, draftA)).toBe(true);
    expect(readMatchDraft(storage, "user-a", "latest:m1:v1", now)).toEqual({
      status: "ok",
      draft: draftA,
    });
    // Account and source isolation.
    expect(readMatchDraft(storage, "user-b", "latest:m1:v1", now)).toEqual({
      status: "none",
    });
    expect(readMatchDraft(storage, "user-a", "from:old-id", now)).toEqual({
      status: "none",
    });

    // Outdated version is discarded automatically.
    writeMatchDraft(storage, { ...draftA, version: 1 });
    expect(readMatchDraft(storage, "user-a", "latest:m1:v1", now)).toEqual({
      status: "invalid",
    });
    expect(readMatchDraft(storage, "user-a", "latest:m1:v1", now)).toEqual({
      status: "none",
    });

    // Invalid option or legacy key is discarded automatically.
    writeMatchDraft(storage, {
      ...draftA,
      answers: { hours: "9" },
    });
    expect(readMatchDraft(storage, "user-a", "latest:m1:v1", now)).toEqual({
      status: "invalid",
    });
    writeMatchDraft(storage, {
      ...draftA,
      answers: { skill0: "1" },
    });
    expect(readMatchDraft(storage, "user-a", "latest:m1:v1", now)).toEqual({
      status: "invalid",
    });

    // Expired draft (>30 days) is discarded.
    writeMatchDraft(storage, draftA);
    expect(
      readMatchDraft(
        storage,
        "user-a",
        "latest:m1:v1",
        now + 31 * 24 * 60 * 60 * 1000,
      ),
    ).toEqual({ status: "invalid" });

    // Clear removes draft.
    writeMatchDraft(storage, draftA);
    expect(clearMatchDraft(storage, "user-a", "latest:m1:v1")).toBe(true);
    expect(readMatchDraft(storage, "user-a", "latest:m1:v1", now)).toEqual({
      status: "none",
    });

    // Disabled/throwing storage fails gracefully.
    const brokenStorage = {
      getItem: () => {
        throw new Error("SecurityError");
      },
      setItem: () => {
        throw new Error("QuotaExceededError");
      },
      removeItem: () => {
        throw new Error("SecurityError");
      },
    };
    expect(
      readMatchDraft(brokenStorage, "user-a", "latest:m1:v1", now),
    ).toEqual({ status: "unavailable" });
    expect(writeMatchDraft(brokenStorage, draftA)).toBe(false);
    expect(clearMatchDraft(brokenStorage, "user-a", "latest:m1:v1")).toBe(false);
  });
});

describe("AC3 full-pool rotation, compatibility, and explanation consistency", () => {
  const mk = (id: string, fitScore: number, hard = false) => ({
    petId: id,
    fitScore,
    hard,
    reasons: [`Reason ${id}`],
    cautions: hard ? ["Hard flag"] : [],
    firstWeekTips: [`Tip ${id}`],
  });

  it("rotates beyond top 10, prioritizes unseen suitable pets, cycles cleanly, and never swaps in hard conflicts", () => {
    const pool = [
      ...Array.from({ length: 12 }, (_, i) =>
        mk(`S${String(i + 1).padStart(2, "0")}`, 95 - i),
      ),
      mk("H01", 40, true),
      mk("H02", 38, true),
    ];

    const first = selectMatchBatch(pool, { limit: 5 });
    expect(first.selected.map((p) => p.petId)).toEqual([
      "S01",
      "S02",
      "S03",
      "S04",
      "S05",
    ]);
    expect(first.rotation.eligibleCount).toBe(14);
    expect(first.rotation.suitableCount).toBe(12);
    expect(first.rotation.noAlternatives).toBe(false);

    const second = selectMatchBatch(pool, {
      limit: 5,
      isRerun: true,
      seenIds: first.rotation.seenIds,
      previousCycleCount: first.rotation.cycleCount,
      previousShownIds: first.rotation.lastShownIds,
    });
    expect(second.selected.map((p) => p.petId)).toEqual([
      "S06",
      "S07",
      "S08",
      "S09",
      "S10",
    ]);
    expect(second.rotation.cycled).toBe(false);

    const third = selectMatchBatch(pool, {
      limit: 5,
      isRerun: true,
      seenIds: second.rotation.seenIds,
      previousCycleCount: second.rotation.cycleCount,
      previousShownIds: second.rotation.lastShownIds,
    });
    // Remaining unseen S11, S12 MUST appear, wrapped with suitable pets not in second batch (S01..S03), never H01/H02.
    const thirdIds = third.selected.map((p) => p.petId);
    expect(thirdIds).toContain("S11");
    expect(thirdIds).toContain("S12");
    expect(thirdIds).not.toContain("H01");
    expect(thirdIds).not.toContain("H02");
    expect(thirdIds.every((id) => id.startsWith("S"))).toBe(true);
    expect(third.rotation.cycled).toBe(true);
    expect(third.rotation.cycleCount).toBe(1);
    // Original fitScores stay untouched.
    for (const item of third.selected) {
      expect(item.fitScore).toBe(
        pool.find((orig) => orig.petId === item.petId)!.fitScore,
      );
    }
  });

  it("flags noAlternatives when 5 or fewer suitable pets exist without pulling in hard conflicts", () => {
    const pool = [
      mk("S1", 92),
      mk("S2", 90),
      mk("S3", 88),
      mk("S4", 86),
      mk("S5", 84),
      mk("H1", 40, true),
    ];
    const rerun = selectMatchBatch(pool, {
      limit: 5,
      isRerun: true,
      seenIds: ["S1", "S2", "S3", "S4", "S5"],
    });
    expect(rerun.selected.map((p) => p.petId)).toEqual([
      "S1",
      "S2",
      "S3",
      "S4",
      "S5",
    ]);
    expect(rerun.rotation.noAlternatives).toBe(true);
    expect(rerun.rotation.suitableCount).toBe(5);
    expect(rerun.rotation.eligibleCount).toBe(6);

    const smallPool = [mk("S1", 90), mk("S2", 85), mk("S3", 80)];
    const smallRerun = selectMatchBatch(smallPool, {
      limit: 5,
      isRerun: true,
      seenIds: ["S1", "S2", "S3"],
    });
    expect(smallRerun.selected).toHaveLength(3);
    expect(smallRerun.rotation.noAlternatives).toBe(true);
  });

  it("parses legacy MatchResult records lacking rotation metadata as seen", () => {
    const legacy = JSON.stringify({
      provider: "rules",
      rankings: [{ petId: "OLD1" }, { petId: "OLD2" }],
    });
    expect(parseRotationMeta(legacy)).toEqual({
      seenIds: ["OLD1", "OLD2"],
      lastShownIds: ["OLD1", "OLD2"],
      eligibleCount: 2,
      suitableCount: 2,
      cycleCount: 0,
      cycled: false,
      noAlternatives: false,
      comparisonAdded: false,
    });
    expect(parseRotationMeta("not-json")).toBeNull();
  });

  it("keeps explainMatches aligned with the rotated batch", async () => {
    const pool = Array.from({ length: 8 }, (_, i) =>
      mk(`P${i + 1}`, 95 - i),
    );
    const rotated = selectMatchBatch(pool, {
      limit: 5,
      isRerun: true,
      seenIds: ["P1", "P2", "P3", "P4", "P5"],
    });
    const explain = vi.fn().mockResolvedValue({
      rankings: rotated.selected.map((r) => ({ ...r })),
      speciesAdvice: "Advice",
      overallSummary: "Summary",
    });
    const result = await explainMatches({}, rotated.selected, "en", {
      explain,
    });
    expect(result.provider).toBe("llm");
    expect(result.rankings.map((r) => r.petId)).toEqual(
      rotated.selected.map((r) => r.petId),
    );
  });
});

describe("AC4 score calibration, confidence cap, appearance cap, and top-5 retention", () => {
  const fullAnswers = {
    hours: "2",
    work: "0",
    trips: "0",
    sleep: "0",
    exercise: "1",
    play: "1",
    out: "0",
    type: "2",
    area: "2",
    lift: "1",
    yard: "1",
    rent: "0",
    experience: "1",
    clean: "1",
    groom: "2",
    patience: "4",
    noise: "4",
    shed: "4",
    money: "2",
    independent: "1",
    quiet: "0",
    kids: "0",
    other: "0",
    allergy: "0",
    appearance: "1",
  };

  it("allows true 100% with complete answers, caps missing answers, and blocks appearance from inflating to 100%", () => {
    const perfectPet: Candidate = { ...baseline, id: "perfect", energy: 2 };
    expect(rankPets(fullAnswers, [perfectPet])[0].fitScore).toBe(100);

    // Missing optional answers lower the confidence ceiling below 100%.
    const sparse = rankPets(
      { hours: "2", play: "1", area: "2", experience: "1", allergy: "0" },
      [perfectPet],
    )[0];
    expect(sparse.fitScore).toBeLessThan(100);

    // Appearance bonus cannot push a near-perfect (<100) pet to 100%.
    const nearPerfect: Candidate = {
      ...baseline,
      id: "near",
      energy: 2,
      friendliness: 4,
      coatColors: '["black"]',
    };
    const prefs = { "品種=Mix": 3, "毛色=black": 3 };
    const withoutAppearance = rankPets(
      { ...fullAnswers, appearance: "0" },
      [nearPerfect],
      prefs,
    )[0];
    const withAppearance = rankPets(
      { ...fullAnswers, appearance: "1" },
      [nearPerfect],
      prefs,
    )[0];
    expect(withoutAppearance.fitScore).toBeLessThan(100);
    expect(withAppearance.fitScore).toBe(99);
    expect(withAppearance.fitScore).toBeLessThan(100);
  });

  it("preserves relative differences among high-scoring pets when answers are missing and never lets appearance reach 100%", () => {
    const sparseAnswers = {
      hours: "2",
      play: "1",
      area: "2",
      experience: "1",
      allergy: "0",
    };
    const highA: Candidate = {
      ...baseline,
      id: "highA",
      energy: 3,
      independence: 3,
      noise: 1,
      friendliness: 5,
      grooming: 1,
      trainability: 5,
    };
    const highB: Candidate = {
      ...baseline,
      id: "highB",
      energy: 3,
      independence: 3,
      noise: 3,
      friendliness: 4,
      grooming: 2,
      trainability: 3,
    };
    const highC: Candidate = {
      ...baseline,
      id: "highC",
      energy: 3,
      independence: 4,
      noise: 3,
      friendliness: 3,
      grooming: 3,
      trainability: 3,
    };
    const ranked = rankPets(sparseAnswers, [highC, highB, highA]);
    expect(ranked.map((r) => r.petId)).toEqual(["highA", "highB", "highC"]);
    expect(ranked[0].fitScore).toBeGreaterThan(ranked[1].fitScore);
    expect(ranked[1].fitScore).toBeGreaterThan(ranked[2].fitScore);
    expect(ranked[0].fitScore).toBeLessThan(100);

    // Even with only 1 missing optional select and max appearance bonus, score stays below 100.
    const { money: _omitMoney, ...almostFull } = fullAnswers;
    void _omitMoney;
    const perfectPet: Candidate = {
      ...baseline,
      id: "almost-perfect",
      energy: 2,
      coatColors: '["black"]',
    };
    const boosted = rankPets(
      almostFull,
      [perfectPet],
      { "品種=Mix": 3, "毛色=black": 3 },
    )[0];
    expect(boosted.fitScore).toBeLessThan(100);
  });

  it("differentiates noise, grooming, trainability, and active-user energy mismatch", () => {
    const quietPet: Candidate = { ...baseline, id: "n1", energy: 2, noise: 1 };
    const midNoisePet: Candidate = {
      ...baseline,
      id: "n2",
      energy: 2,
      noise: 2,
    };
    const louderPet: Candidate = {
      ...baseline,
      id: "n3",
      energy: 2,
      noise: 3,
    };
    const noiseRanked = rankPets(
      { ...fullAnswers, noise: "1" },
      [quietPet, midNoisePet, louderPet],
    );
    expect(noiseRanked.map((r) => r.petId)).toEqual(["n1", "n2", "n3"]);
    expect(noiseRanked[0].fitScore).toBeGreaterThan(noiseRanked[2].fitScore);

    const easyTrain: Candidate = {
      ...baseline,
      id: "t4",
      energy: 2,
      trainability: 4,
    };
    const midTrain: Candidate = {
      ...baseline,
      id: "t3",
      energy: 2,
      trainability: 3,
    };
    const trainRanked = rankPets(fullAnswers, [easyTrain, midTrain]);
    expect(trainRanked[0].fitScore).toBeGreaterThanOrEqual(
      trainRanked[1].fitScore,
    );

    const lowEnergy: Candidate = { ...baseline, id: "e1", energy: 1 };
    const midEnergy: Candidate = { ...baseline, id: "e3", energy: 3 };
    const highEnergy: Candidate = { ...baseline, id: "e5", energy: 5 };
    const activeRanked = rankPets(
      { ...fullAnswers, play: "2", exercise: "2", out: "0" },
      [lowEnergy, midEnergy],
    );
    // Surplus play time is an available upper bound, so lower-energy pets are not penalized.
    expect(activeRanked[0].fitScore).toBe(activeRanked[1].fitScore);
    const shortPlayRanked = rankPets(
      { ...fullAnswers, play: "0", exercise: "0", out: "0" },
      [lowEnergy, highEnergy],
    );
    expect(shortPlayRanked[0].petId).toBe("e1");
    expect(shortPlayRanked[0].fitScore).toBeGreaterThan(
      shortPlayRanked[1].fitScore,
    );
  });

  it("keeps the top 5 highest-scoring suitable pets on first run even when all score 100, and rotates unseen candidates on rerun without hard conflicts", () => {
    const mk = (id: string, fitScore: number, hard = false) => ({
      petId: id,
      fitScore,
      hard,
      reasons: [],
      cautions: [],
      firstWeekTips: [],
    });

    const withSuitable = [
      mk("P1", 100),
      mk("P2", 100),
      mk("P3", 100),
      mk("P4", 100),
      mk("P5", 100),
      mk("P6", 100),
      mk("C7", 94),
      mk("H8", 40, true),
    ];
    const batch = selectMatchBatch(withSuitable, { limit: 5, isRerun: false });
    expect(batch.rotation.comparisonAdded).toBe(false);
    expect(batch.rotation.comparisonPetId).toBeUndefined();
    expect(batch.selected.map((p) => p.petId)).toEqual([
      "P1",
      "P2",
      "P3",
      "P4",
      "P5",
    ]);
    expect(batch.selected.every((p) => p.fitScore === 100)).toBe(true);

    // Rerun rotates unseen suitable candidates (P6 and C7) while excluding H8.
    const rerun = selectMatchBatch(withSuitable, {
      limit: 5,
      isRerun: true,
      seenIds: batch.rotation.seenIds,
      previousCycleCount: batch.rotation.cycleCount,
      previousShownIds: batch.rotation.lastShownIds,
    });
    const rerunIds = rerun.selected.map((p) => p.petId);
    expect(rerunIds).toContain("P6");
    expect(rerunIds).toContain("C7");
    expect(rerunIds).not.toContain("H8");
    expect(rerun.selected.find((p) => p.petId === "C7")!.fitScore).toBe(94);

    const onlyHardBelow = [
      mk("P1", 100),
      mk("P2", 100),
      mk("P3", 100),
      mk("P4", 100),
      mk("P5", 100),
      mk("H6", 42, true),
    ];
    const hardBatch = selectMatchBatch(onlyHardBelow, {
      limit: 5,
      isRerun: false,
    });
    expect(hardBatch.rotation.comparisonAdded).toBe(false);
    expect(hardBatch.selected.map((p) => p.petId)).toEqual([
      "P1",
      "P2",
      "P3",
      "P4",
      "P5",
    ]);
    expect(hardBatch.selected.map((p) => p.petId)).not.toContain("H6");
  });
});
