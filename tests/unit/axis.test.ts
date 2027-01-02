import { createElement } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import {
  SINGLE_AXIS_SYSTEM_PROMPTS,
  buildPetAxisRubrics,
  buildSingleAxisUserContent,
  computeAxisRubricItemKey,
  validateSingleAxisBatchChoices,
  type SingleAxisRubricItem,
} from "../../src/lib/matching/axis-rubric";
import {
  DIMENSION_IDS,
  buildDimensionExplanations,
  buildPetScoreBreakdown,
  parsePetScoreBreakdown,
  parseScoreBreakdownsByPetId,
  type DimensionId,
  type DimensionPetInput,
} from "../../src/lib/matching/dimensions";
import { rankPets } from "../../src/lib/matching/engine";
import {
  PRODUCTION_SCORE_CONCURRENCY,
  PRODUCTION_SCORE_TIMEOUT_MS,
  SCORE_BATCH_SIZE,
  buildSingleAxisBatchPlan,
  clearMatchScoreCache,
  scoreCandidatesWithAi,
  type ScoreCandidateInput,
} from "../../src/server/ai/match-scoring";
import { ScoreDetails } from "../../src/app/match/result/[id]/ScoreDetails";
import {
  AXIS_BASE_ANSWERS,
  AXIS_FIXED_CANDIDATES,
  FULL_AXIS_SYNTHETIC_COUNT,
  buildAxisScenarioAnswers,
  buildFullAxisCandidates,
  runIaiAxisCheck,
} from "../../scripts/test-iai-axis";

const createdMatchRows: Array<{
  results: string;
  provider: string;
  model: string | null;
}> = [];

const dbPets = AXIS_FIXED_CANDIDATES.map((p) => ({
  ...p,
  moderationStatus: "VISIBLE",
  shelter: { city: "台北市", disabledAt: null },
}));

vi.mock("server-only", () => ({}));
vi.mock("@/features/forms/locale", () => ({
  formLocale: vi.fn(async () => "zh-TW"),
}));
vi.mock("@/server/adoption-options", () => ({
  readOptions: vi.fn(async () => ({})),
}));
vi.mock("@/server/db", () => ({
  db: {
    pet: {
      findMany: vi.fn(async () => dbPets),
    },
    preferenceProfile: {
      findUnique: vi.fn(async () => null),
    },
    $transaction: vi.fn(async (fn: (tx: unknown) => Promise<unknown>) =>
      fn({
        lifestyleProfile: {
          findFirst: vi.fn(async () => null),
          create: vi.fn(async () => ({ id: "prof-axis-1" })),
        },
        matchResult: {
          create: vi.fn(
            async (args: {
              data: { results: string; provider: string; model: string | null };
            }) => {
              createdMatchRows.push({
                results: args.data.results,
                provider: args.data.provider,
                model: args.data.model,
              });
              return { id: `match-axis-${createdMatchRows.length}` };
            },
          ),
        },
      }),
    ),
  },
}));

const { saveMatch } = await import("../../src/server/save-match");

function pickFromSingleAxisPrompt(
  userContent: string,
  pickIndex: (itemIdx: number, optionCount: number, block: string) => number = () => 0,
): Record<string, number> {
  const blocks = userContent.split("\n\n").filter((b) => b.startsWith("#"));
  const out: Record<string, number> = {};
  blocks.forEach((block, bi) => {
    const scores = block
      .split("\n")
      .slice(1)
      .map((line) => /^\s*(\d+)分：/.exec(line))
      .filter((m): m is RegExpExecArray => m !== null)
      .map((m) => Number(m[1]));
    const idx = Math.max(
      0,
      Math.min(scores.length - 1, pickIndex(bi, scores.length, block)),
    );
    out[String(bi)] = scores[idx];
  });
  return out;
}

function detectAxisFromSystemPrompt(systemPrompt: string): DimensionId | null {
  for (const axis of DIMENSION_IDS) {
    if (systemPrompt.startsWith(SINGLE_AXIS_SYSTEM_PROMPTS[axis])) {
      return axis;
    }
  }
  return null;
}

function toScoreInputs(
  candidates: readonly {
    id: string;
    species: string;
    size: string;
    ageMonths: number;
    energy: number;
    independence: number;
    noise: number;
    friendliness: number;
    grooming: number;
    trainability: number;
    specialNeeds: boolean;
    childFit: boolean | null;
    petFit: boolean | null;
  }[],
): ScoreCandidateInput[] {
  return candidates.map((p) => ({
    id: p.id,
    species: p.species,
    size: p.size,
    ageMonths: p.ageMonths,
    energy: p.energy,
    independence: p.independence,
    noise: p.noise,
    friendliness: p.friendliness,
    grooming: p.grooming,
    trainability: p.trainability,
    specialNeeds: p.specialNeeds,
    childFit: p.childFit,
    petFit: p.petFit,
  }));
}

const sampleEnergy5Cat: DimensionPetInput = {
  species: "CAT",
  size: "S",
  ageMonths: 20,
  energy: 5,
  independence: 4,
  noise: 1,
  friendliness: 4,
  grooming: 2,
  trainability: 4,
  specialNeeds: false,
  childFit: true,
  petFit: true,
};

afterEach(() => {
  clearMatchScoreCache();
  createdMatchRows.length = 0;
});

describe("axis-056 r4 AC1: physical per-axis split, direct integer scores, >=2 distinct options, and retry", () => {
  it("keeps batch size 6, concurrency 4, and production scoring timeout within the 105s client budget", () => {
    expect(SCORE_BATCH_SIZE).toBe(6);
    expect(PRODUCTION_SCORE_CONCURRENCY).toBe(4);
    expect(PRODUCTION_SCORE_TIMEOUT_MS + 60_000).toBeLessThanOrEqual(105_000);
  });

  it("physically splits 5 axes into separate isolated calls using direct scores, removing unconditional full-score bias", async () => {
    const scoreInputs = toScoreInputs(AXIS_FIXED_CANDIDATES);
    const axisLabels: Record<DimensionId, string> = {
      routine: "作息與獨處",
      activity: "活動與空間",
      noise: "聲量與環境",
      care: "整理與照護",
      household: "家庭相處",
    };

    const captureCalls = async (
      answers: typeof AXIS_BASE_ANSWERS,
      hardIds: ReadonlySet<string> = new Set(),
      reverse = false,
    ) => {
      const list = reverse ? [...AXIS_FIXED_CANDIDATES].reverse() : AXIS_FIXED_CANDIDATES;
      const baseRanked = rankPets(answers, list, {}, "zh-TW").map((r) => ({
        ...r,
        hard: hardIds.has(r.petId),
      }));
      const callsByAxis = new Map<DimensionId, Array<{ sys: string; user: string }>>();
      const res = await scoreCandidatesWithAi({
        answers,
        baseRanked,
        candidates: scoreInputs,
        options: { batchSize: 6, maxConcurrency: 4, useCache: false },
        provider: {
          mode: "axis-rubric",
          score: async (payload, opts) => {
            const sys = opts?.systemPrompt ?? "";
            const axis = detectAxisFromSystemPrompt(sys);
            expect(axis).not.toBeNull();
            // System prompt mentions strictly ONE axis name (no other axis labels)
            for (const other of DIMENSION_IDS) {
              if (other === axis) continue;
              expect(sys).not.toContain(axisLabels[other]);
            }
            // Removed unconditional full-score bias; asks model to distinguish margin/limit/risk
            expect(sys).not.toContain("優先選滿分（20分）");
            expect(sys).toContain("條件充分且有餘裕");
            expect(sys).toContain("18–19分");
            expect(sys).toContain("不可回傳索引");
            // User payload contains NO pet IDs, NO hard-conflict marker, NO total score, NO index prefix
            expect(payload).not.toContain("syn-axis-");
            expect(payload).not.toContain("[硬衝突]");
            expect(payload).not.toContain("硬衝突");
            expect(payload).not.toContain("總分");
            expect(payload).not.toMatch(/^\s*\d+=\d+分：/m);
            // User payload shows direct score AND full reason text
            expect(payload).toMatch(/^\s*\d+分：/m);

            const arr = callsByAxis.get(axis!) ?? [];
            arr.push({ sys, user: payload });
            callsByAxis.set(axis!, arr);
            return pickFromSingleAxisPrompt(payload, () => 0);
          },
        },
      });
      expect(res.provider).toBe("llm");
      expect(callsByAxis.size).toBe(5);
      return callsByAxis;
    };

    const baseCalls = await captureCalls(AXIS_BASE_ANSWERS);
    // Changing candidate order AND marking hard conflicts produces byte-for-byte identical payloads
    const reorderedHardCalls = await captureCalls(
      AXIS_BASE_ANSWERS,
      new Set(["syn-axis-01", "syn-axis-04"]),
      true,
    );
    for (const axis of DIMENSION_IDS) {
      expect(reorderedHardCalls.get(axis)).toEqual(baseCalls.get(axis));
    }

    // Changing one variable (groom) produces byte-for-byte identical payloads on all 4 other axes
    const groomChangedCalls = await captureCalls({
      ...AXIS_BASE_ANSWERS,
      groom: "0",
    });
    for (const axis of DIMENSION_IDS) {
      if (axis === "care") {
        expect(groomChangedCalls.get(axis)).not.toEqual(baseCalls.get(axis));
      } else {
        expect(groomChangedCalls.get(axis)).toEqual(baseCalls.get(axis));
      }
    }

    // Deduplication check: across 6 fixed pets, noise values are 1,1,5,1,2,1 => only 3 unique items!
    const noiseUser = baseCalls.get("noise")![0].user;
    const noiseBlocks = noiseUser.split("\n\n").filter((b) => b.startsWith("#"));
    expect(noiseBlocks).toHaveLength(3);
  });

  it("deduplicates identical evidence items and hits per-axis cache for unchanged axes", async () => {
    const scoreInputs = toScoreInputs(AXIS_FIXED_CANDIDATES);
    const baseRanked = rankPets(AXIS_BASE_ANSWERS, AXIS_FIXED_CANDIDATES, {}, "zh-TW");
    const firstAxes: DimensionId[] = [];
    const secondAxes: DimensionId[] = [];

    const makeProvider = (sink: DimensionId[]) => ({
      mode: "axis-rubric" as const,
      score: async (payload: string, opts?: { systemPrompt?: string }) => {
        const axis = detectAxisFromSystemPrompt(opts?.systemPrompt ?? "")!;
        sink.push(axis);
        return pickFromSingleAxisPrompt(payload, () => 0);
      },
    });

    const first = await scoreCandidatesWithAi({
      answers: AXIS_BASE_ANSWERS,
      baseRanked,
      candidates: scoreInputs,
      options: { batchSize: 6, maxConcurrency: 4, cacheTtlMs: 5000 },
      provider: makeProvider(firstAxes),
    });
    expect(first.provider).toBe("llm");
    expect(first.cacheHit).toBe(false);
    expect(firstAxes.sort()).toEqual([...DIMENSION_IDS].sort());

    // Exact repeat hits 100% cache (0 calls)
    const repeat = await scoreCandidatesWithAi({
      answers: AXIS_BASE_ANSWERS,
      baseRanked,
      candidates: scoreInputs,
      options: { batchSize: 6, maxConcurrency: 4, cacheTtlMs: 5000 },
      provider: {
        mode: "axis-rubric",
        score: async () => {
          throw new Error("should hit per-axis cache");
        },
      },
    });
    expect(repeat.cacheHit).toBe(true);
    expect(repeat.batchCount).toBe(0);

    // Changing only `groom` calls ONLY `care`; the other 4 axes reuse cache!
    const changed = await scoreCandidatesWithAi({
      answers: { ...AXIS_BASE_ANSWERS, groom: "0" },
      baseRanked,
      candidates: scoreInputs,
      options: { batchSize: 6, maxConcurrency: 4, cacheTtlMs: 5000 },
      provider: makeProvider(secondAxes),
    });
    expect(changed.provider).toBe("llm");
    expect(secondAxes).toEqual(["care"]);

    // Verify mutation of returned choice does not poison cache
    const mutable = changed.axisChoicesById!.get("syn-axis-04")![0] as {
      reasonZh: string;
    };
    const origReason = mutable.reasonZh;
    mutable.reasonZh = "TAMPERED";
    const verify = await scoreCandidatesWithAi({
      answers: { ...AXIS_BASE_ANSWERS, groom: "0" },
      baseRanked,
      candidates: scoreInputs,
      options: { batchSize: 6, maxConcurrency: 4, cacheTtlMs: 5000 },
      provider: {
        mode: "axis-rubric",
        score: async () => {
          throw new Error("should hit cache");
        },
      },
    });
    expect(verify.cacheHit).toBe(true);
    expect(verify.axisChoicesById?.get("syn-axis-04")![0].reasonZh).toBe(
      origReason,
    );
  });

  it("validates direct integer scores strictly, rejects indices/unlisted scores/suspicious uniform copies, and fails closed after 1 retry", async () => {
    const energy5Rubric = buildPetAxisRubrics(
      { ...AXIS_BASE_ANSWERS, play: "0" },
      "e5",
      sampleEnergy5Cat,
      false,
    ).axes[1];
    const otherRubric = buildPetAxisRubrics(
      { ...AXIS_BASE_ANSWERS, play: "0" },
      "e4",
      { ...sampleEnergy5Cat, energy: 4 },
      false,
    ).axes[1];
    const items: SingleAxisRubricItem[] = [
      { ...energy5Rubric, key: computeAxisRubricItemKey(energy5Rubric) },
      { ...otherRubric, key: computeAxisRubricItemKey(otherRubric) },
    ];

    // Valid direct listed scores
    const validScores = validateSingleAxisBatchChoices({ "0": 9, "1": 10 }, items);
    expect(validScores.ok).toBe(true);
    if (validScores.ok) {
      expect(validScores.choices.get(items[0].key)?.score).toBe(9);
      expect(validScores.choices.get(items[1].key)?.score).toBe(10);
    }

    const validAlt = validateSingleAxisBatchChoices({ "0": 6, "1": 10 }, items);
    expect(validAlt.ok).toBe(true);
    if (validAlt.ok) {
      expect(validAlt.choices.get(items[0].key)?.score).toBe(6);
    }

    // Legacy index format (0/1) is rejected as invalid_score
    const indexRejected = validateSingleAxisBatchChoices({ "0": 0, "1": 1 }, items);
    expect(indexRejected.ok).toBe(false);
    if (!indexRejected.ok) expect(indexRejected.reason).toBe("invalid_score");

    // Unlisted score (even within 0..20) is strictly rejected
    const unlisted = validateSingleAxisBatchChoices({ "0": 8, "1": 10 }, items);
    expect(unlisted.ok).toBe(false);
    if (!unlisted.ok) expect(unlisted.reason).toBe("invalid_score");

    const badString = validateSingleAxisBatchChoices(
      { "0": "SECRET_RAW", "1": 10 },
      items,
    );
    expect(badString.ok).toBe(false);
    if (!badString.ok) {
      expect(badString.reason).toBe("invalid_score");
      expect(badString.detail).not.toContain("SECRET_RAW");
    }

    const badNeg = validateSingleAxisBatchChoices({ "0": -1, "1": 10 }, items);
    expect(badNeg.ok).toBe(false);
    if (!badNeg.ok) expect(badNeg.reason).toBe("invalid_score");

    const badFloat = validateSingleAxisBatchChoices({ "0": 9.5, "1": 10 }, items);
    expect(badFloat.ok).toBe(false);
    if (!badFloat.ok) expect(badFloat.reason).toBe("invalid_score");

    // Legacy array / missing / extra key rejected as invalid_shape
    const badArray = validateSingleAxisBatchChoices([9, 10], items);
    expect(badArray.ok).toBe(false);
    if (!badArray.ok) expect(badArray.reason).toBe("invalid_shape");

    const missingKey = validateSingleAxisBatchChoices({ "0": 9 }, items);
    expect(missingKey.ok).toBe(false);
    if (!missingKey.ok) expect(missingKey.reason).toBe("invalid_shape");

    const extraKey = validateSingleAxisBatchChoices(
      { "0": 9, "1": 10, total: 19 },
      items,
    );
    expect(extraKey.ok).toBe(false);
    if (!extraKey.ok) expect(extraKey.reason).toBe("invalid_shape");

    // Suspicious uniform batch copy across aligned and needs_confirm tiers is rejected
    const mixedItems: SingleAxisRubricItem[] = [
      {
        axis: "routine",
        evidenceZh: "a",
        evidenceEn: "a",
        signature: "R:a",
        key: "k-aligned",
        options: [
          { code: "RF1", score: 20, kind: "aligned", reasonZh: "r1", reasonEn: "r1" },
          { code: "RF2", score: 18, kind: "aligned", reasonZh: "r2", reasonEn: "r2" },
        ],
      },
      {
        axis: "routine",
        evidenceZh: "b",
        evidenceEn: "b",
        signature: "R:b",
        key: "k-confirm",
        options: [
          { code: "RC1", score: 18, kind: "needs_confirm", reasonZh: "c1", reasonEn: "c1" },
          { code: "RC2", score: 16, kind: "needs_confirm", reasonZh: "c2", reasonEn: "c2" },
        ],
      },
    ];
    const suspiciousCopy = validateSingleAxisBatchChoices(
      { "0": 18, "1": 18 },
      mixedItems,
    );
    expect(suspiciousCopy.ok).toBe(false);
    if (!suspiciousCopy.ok) {
      expect(suspiciousCopy.reason).toBe("uniform_batch_copy");
    }

    // Legitimate same score across two aligned items IS allowed
    const alignedPair: SingleAxisRubricItem[] = [
      mixedItems[0],
      { ...mixedItems[0], signature: "R:a2", key: "k-aligned-2" },
    ];
    expect(validateSingleAxisBatchChoices({ "0": 20, "1": 20 }, alignedPair).ok).toBe(true);

    // Fail closed after 1 retry when one axis returns an unlisted score
    const scoreInputs = toScoreInputs(AXIS_FIXED_CANDIDATES);
    const baseRanked = rankPets(
      { ...AXIS_BASE_ANSWERS, play: "0" },
      AXIS_FIXED_CANDIDATES,
      {},
      "zh-TW",
    );
    let activityCalls = 0;
    const fallback = await scoreCandidatesWithAi({
      answers: { ...AXIS_BASE_ANSWERS, play: "0" },
      baseRanked,
      candidates: scoreInputs,
      options: { batchSize: 6, maxConcurrency: 1, useCache: false },
      provider: {
        mode: "axis-rubric",
        score: async (payload, opts) => {
          const axis = detectAxisFromSystemPrompt(opts?.systemPrompt ?? "");
          if (axis === "activity") {
            activityCalls += 1;
            const out = pickFromSingleAxisPrompt(payload, () => 0);
            out["0"] = 17;
            return out;
          }
          return pickFromSingleAxisPrompt(payload, () => 0);
        },
      },
    });
    expect(activityCalls).toBe(2);
    expect(fallback.provider).toBe("rules");
    expect(fallback.fallbackReason).toBe("invalid_score");
    expect(fallback.axisChoicesById).toBeNull();
  });
});

describe("axis-056 r4 AC2: >=2 distinct scores, grounded reasons without fabricated deductions, concise ScoreDetails UI", () => {
  it("contains zero fabricated deduction phrases across a broad matrix of answers and pets", () => {
    const bannedZh = ["訪客", "門鈴", "剪指甲", "環境豐富化", "豐富化", "磨合", "緩衝"];
    const bannedEn = ["visitor", "doorbell", "nail trim", "enrichment", "buffer"];
    const answerVariants = [
      {},
      AXIS_BASE_ANSWERS,
      { ...AXIS_BASE_ANSWERS, hours: "0", trips: "2", independent: "1" },
      { ...AXIS_BASE_ANSWERS, hours: "1", trips: "1", work: "1" },
      { ...AXIS_BASE_ANSWERS, play: "0", area: "0", lift: "0", type: "0", rent: "1" },
      { ...AXIS_BASE_ANSWERS, play: "1", area: "1", exercise: "0" },
      { ...AXIS_BASE_ANSWERS, noise: "0", quiet: "1", sleep: "0" },
      { ...AXIS_BASE_ANSWERS, quiet: "1" },
      { ...AXIS_BASE_ANSWERS, groom: "0", allergy: "2", money: "0", experience: "0" },
      { ...AXIS_BASE_ANSWERS, groom: "1", allergy: "1", experience: "0", patience: "0" },
      { ...AXIS_BASE_ANSWERS, kids: "1", other: "1" },
      { ...AXIS_BASE_ANSWERS, kids: "1", other: "0" },
    ];
    const petVariants: DimensionPetInput[] = [
      sampleEnergy5Cat,
      {
        ...sampleEnergy5Cat,
        species: "DOG",
        size: "L",
        ageMonths: 6,
        independence: 1,
        energy: 5,
        noise: 5,
        grooming: 5,
        trainability: 1,
        specialNeeds: true,
        childFit: false,
        petFit: false,
      },
      {
        ...sampleEnergy5Cat,
        species: "DOG",
        size: "M",
        independence: 2,
        energy: 4,
        noise: 4,
        grooming: 4,
        childFit: null,
        petFit: null,
      },
      {
        ...sampleEnergy5Cat,
        independence: 3,
        energy: 3,
        noise: 3,
        grooming: 3,
        friendliness: 1,
        childFit: false,
        petFit: true,
      },
      {
        ...sampleEnergy5Cat,
        ageMonths: 40,
        energy: 2,
        independence: 5,
        noise: 1,
        friendliness: 5,
        grooming: 1,
        trainability: 5,
        childFit: true,
        petFit: true,
      },
    ];

    for (const ans of answerVariants) {
      for (const pet of petVariants) {
        const set = buildPetAxisRubrics(ans, "check-id", pet, true);
        for (const axis of set.axes) {
          expect(axis.options.length).toBeGreaterThanOrEqual(2);
          const distinctScores = new Set(axis.options.map((o) => o.score));
          expect(distinctScores.size).toBe(axis.options.length);
          expect(distinctScores.size).toBeGreaterThanOrEqual(2);
          expect(axis.options[0].code).not.toBe(axis.options[1].code);
          expect(axis.options[0].reasonZh.trim().length).toBeGreaterThan(0);
          expect(axis.options[0].reasonEn.trim().length).toBeGreaterThan(0);
          expect(axis.options[0].reasonZh).not.toBe(axis.options[1].reasonZh);
          expect(axis.options[0].reasonEn).not.toBe(axis.options[1].reasonEn);
          for (const opt of axis.options) {
            for (const w of bannedZh) expect(opt.reasonZh).not.toContain(w);
            for (const w of bannedEn)
              expect(opt.reasonEn.toLowerCase()).not.toContain(w);
          }
          const item: SingleAxisRubricItem = {
            ...axis,
            key: computeAxisRubricItemKey(axis),
          };
          const content = buildSingleAxisUserContent([item]);
          expect(content).not.toContain("check-id");
          expect(content).not.toContain("硬衝突");
          expect(content).not.toMatch(/^\s*\d+=\d+分：/m);
          for (const opt of axis.options) {
            expect(content).toContain(`  ${opt.score}分：${opt.reasonZh}`);
          }
        }
      }
    }
  });

  it("gives full score (20) cleanly on complete known matches, handles no-kids, unknown, noise direction, allergy, and cat copy", () => {
    const cleanPet: DimensionPetInput = {
      species: "CAT",
      size: "S",
      ageMonths: 40,
      energy: 2,
      independence: 5,
      noise: 1,
      friendliness: 5,
      grooming: 1,
      trainability: 5,
      specialNeeds: false,
      childFit: false,
      petFit: false,
    };
    const cleanSet = buildPetAxisRubrics(
      { ...AXIS_BASE_ANSWERS, kids: "0", other: "0" },
      "clean",
      cleanPet,
      false,
    );
    for (const axis of cleanSet.axes) {
      expect(axis.options).toHaveLength(2);
      expect(axis.options[0].score).toBe(20);
      expect(axis.options[1].score).toBe(19);
      expect(axis.options[0].kind).toBe("aligned");
      expect(axis.options[1].kind).toBe("aligned");
    }

    // Energy 5 with under 15 min play <= 9 (total < 90) and cat copy without leash walks
    const e5 = buildPetAxisRubrics(
      { ...AXIS_BASE_ANSWERS, play: "0" },
      "cat-e5",
      sampleEnergy5Cat,
      false,
    );
    expect(Math.max(...e5.axes[1].options.map((o) => o.score))).toBeLessThanOrEqual(9);
    expect(Math.max(...e5.axes[1].options.map((o) => o.score)) + 80).toBeLessThan(90);
    for (const opt of e5.axes[1].options) {
      expect(opt.reasonZh).not.toContain("牽繩散步");
      expect(opt.reasonEn).not.toContain("leash walk");
    }

    // Unknown compatibility is NOT treated as incompatible
    const unknownChild = buildPetAxisRubrics(
      { ...AXIS_BASE_ANSWERS, kids: "1" },
      "p-cu",
      { ...sampleEnergy5Cat, childFit: null, petFit: null },
      false,
    );
    expect(unknownChild.axes[4].options[0].kind).toBe("needs_confirm");
    expect(unknownChild.axes[4].options[0].reasonZh).toContain("不視為不相容");

    // Noise direction: quiet pet + low tol => 20; loud pet + low tol => <=7; loud pet + high tol => aligned
    const qLow = buildPetAxisRubrics(
      { ...AXIS_BASE_ANSWERS, noise: "0", quiet: "1" },
      "q",
      { ...sampleEnergy5Cat, noise: 1 },
      false,
    );
    expect(qLow.axes[2].options[0].score).toBe(20);
    const lLow = buildPetAxisRubrics(
      { ...AXIS_BASE_ANSWERS, noise: "0" },
      "l",
      { ...sampleEnergy5Cat, noise: 5 },
      false,
    );
    expect(Math.max(...lLow.axes[2].options.map((o) => o.score))).toBeLessThanOrEqual(7);
    const lHigh = buildPetAxisRubrics(
      { ...AXIS_BASE_ANSWERS, noise: "4", quiet: "0" },
      "lh",
      { ...sampleEnergy5Cat, noise: 5 },
      false,
    );
    expect(lHigh.axes[2].options[0].kind).toBe("aligned");

    // Severe allergy never assumes hypoallergenic
    const allergyLow = buildPetAxisRubrics(
      { ...AXIS_BASE_ANSWERS, allergy: "2" },
      "al",
      { ...sampleEnergy5Cat, grooming: 1 },
      false,
    );
    expect(allergyLow.axes[3].options[0].reasonZh).toContain("不可推測為低敏");
    expect(allergyLow.axes[3].options[0].reasonEn).toContain("do not assume hypoallergenic");
  });

  it("persists v2 axisChoices via saveMatch and clarifies AI-selected tier + system rubric reason in ScoreDetails", async () => {
    await saveMatch("user-axis-1", { ...AXIS_BASE_ANSWERS, play: "0" }, false, {
      scoringModel: "Furen-omni",
      scoringOptions: { batchSize: 6, maxConcurrency: 4, useCache: false },
      scoringProvider: {
        mode: "axis-rubric",
        score: async (payload) =>
          pickFromSingleAxisPrompt(payload, (bi, count) =>
            count > 1 ? bi % count : 0,
          ),
      },
      explainProvider: undefined,
    });

    const row = createdMatchRows[0];
    const parsed = JSON.parse(row.results) as {
      rankings: Array<{ petId: string; fitScore: number; hard: boolean }>;
      scoreBreakdowns: Record<string, unknown>;
    };
    expect(parsed.rankings).toHaveLength(5);
    const map = parseScoreBreakdownsByPetId(row.results, parsed.rankings);
    expect(map.size).toBe(5);
    const first = [...map.values()][0];
    expect(first.version).toBe(2);
    expect(first.axisChoices).toHaveLength(5);

    // Tampered axisChoice score mismatch rejected
    const tampered = structuredClone(first);
    (tampered.axisChoices![0] as { score: number }).score = 0;
    expect(parsePetScoreBreakdown(tampered)).toBeNull();

    const htmlZh = renderToStaticMarkup(
      createElement(ScoreDetails, { breakdown: first, en: false }),
    );
    expect(htmlZh).toContain("AI 依各項量尺評分，系統呈現對應理由。");
    expect(htmlZh).not.toContain("理由由系統依量尺呈現");
    expect(htmlZh).toContain("系統對照依據");
    expect(htmlZh).toMatch(/給分理由：|扣分理由：/);
    for (const choice of first.axisChoices!) {
      expect(htmlZh).not.toContain(choice.code);
    }

    const htmlEn = renderToStaticMarkup(
      createElement(ScoreDetails, { breakdown: first, en: true }),
    );
    expect(htmlEn).toContain("AI scores each dimension against its rubric; the system displays the matching reason.");
    expect(htmlEn).toMatch(/Score reason:|Deduction reason:/);
    for (const choice of first.axisChoices!) {
      expect(htmlEn).not.toContain(choice.code);
    }

    // Explicitly verify both full-score (給分理由) and deducted (扣分理由) labels
    const mixedChoices = [
      { ...first.axisChoices![0], score: 20, kind: "aligned" as const, reasonZh: "條件充分", reasonEn: "Ample margin" },
      { ...first.axisChoices![1], score: 18, kind: "aligned" as const, reasonZh: "接近界線", reasonEn: "Near boundary" },
      { ...first.axisChoices![2], score: 20, kind: "aligned" as const, reasonZh: "聲量合適", reasonEn: "Noise fits" },
      { ...first.axisChoices![3], score: 20, kind: "aligned" as const, reasonZh: "照護充裕", reasonEn: "Care fits" },
      { ...first.axisChoices![4], score: 20, kind: "aligned" as const, reasonZh: "家庭吻合", reasonEn: "Household fits" },
    ] as const;
    const mixedBd = buildPetScoreBreakdown({
      petId: "mixed-ui-1",
      dimensions: [20, 18, 20, 20, 20],
      hard: false,
      answers: AXIS_BASE_ANSWERS,
      pet: sampleEnergy5Cat,
      axisChoices: mixedChoices,
    });
    const mixedHtmlZh = renderToStaticMarkup(
      createElement(ScoreDetails, { breakdown: mixedBd, en: false }),
    );
    expect(mixedHtmlZh).toContain("給分理由：");
    expect(mixedHtmlZh).toContain("扣分理由：");
    expect(mixedHtmlZh).not.toMatch(/\b(RF|AF|NF|CF|HF|AE|RU|RG|RM|RS|RO|RT)[1-5]\b/);

    // Legacy v1 stays honest without fabricating AI-selected tiers
    const v1 = buildPetScoreBreakdown({
      petId: "legacy-1",
      dimensions: [19, 18, 20, 19, 19],
      hard: false,
      answers: { hours: "1", play: "1", area: "1" },
      pet: sampleEnergy5Cat,
    });
    expect(buildDimensionExplanations(v1, false)[0].aiChoice).toBeUndefined();
    const htmlV1 = renderToStaticMarkup(
      createElement(ScoreDetails, { breakdown: v1, en: false }),
    );
    expect(htmlV1).toContain("非模型回傳的確切原因");
    expect(htmlV1).not.toContain("給分理由：");
    expect(htmlV1).not.toContain("扣分理由：");
  });
});

describe("axis-056 r4 AC3: scripts/test-iai-axis.ts offline verification", () => {
  const secret = "TOP-SECRET-AXIS-KEY";

  it("refuses to call network when IAI_API_KEY is missing", async () => {
    const fetchSpy = vi.fn();
    const res = await runIaiAxisCheck({
      env: {},
      fetchImpl: fetchSpy as unknown as typeof fetch,
      log: () => {},
      errorLog: () => {},
    });
    expect(res.exitCode).toBe(1);
    expect(fetchSpy).not.toHaveBeenCalled();
    expect(res.errorCategory).toBe("missing_key");
  });

  it("passes baseline + 5 contrasts with zero non-target drift across all 6 pets and hides secrets", async () => {
    const logs: string[] = [];
    const errors: string[] = [];
    const res = await runIaiAxisCheck({
      env: { IAI_API_KEY: secret },
      log: (s) => logs.push(s),
      errorLog: (s) => errors.push(s),
      fetchImpl: vi.fn(async (_url, init) => {
        const body = JSON.parse(String(init?.body)) as {
          messages: Array<{ content: string }>;
        };
        const reply = pickFromSingleAxisPrompt(body.messages[1].content, () => 0);
        return new Response(
          JSON.stringify({
            choices: [{ message: { content: JSON.stringify(reply) } }],
            usage: { prompt_tokens: 200, completion_tokens: 40, total_tokens: 240 },
          }),
          { status: 200 },
        );
      }),
    });
    expect(res.exitCode).toBe(0);
    expect(res.contrasts).toHaveLength(5);
    expect(res.fetchCalls).toBeLessThanOrEqual(res.requestCap);
    for (const c of res.contrasts) {
      expect(c.directionOk).toBe(true);
      expect(c.targetDelta).toBeLessThan(0);
      expect(c.maxNonTargetDrift).toBe(0);
      expect(c.allPetsMaxNonTargetDrift).toBe(0);
    }
    const playReport = res.contrasts.find((c) => c.name === "play")!;
    expect(playReport.afterTotal).toBeLessThan(90);
    expect(logs.join("\n")).toContain("全部6隻非目標最大漂移=0");
    expect([...logs, ...errors].join("\n")).not.toContain(secret);
  });

  it("fails with non_target_drift if ANY non-focus pet drifts on a non-target axis", async () => {
    let callIdx = 0;
    const logs: string[] = [];
    const errors: string[] = [];
    const driftRes = await runIaiAxisCheck({
      env: { IAI_API_KEY: secret },
      log: (s) => logs.push(s),
      errorLog: (s) => errors.push(s),
      fetchImpl: vi.fn(async (_url, init) => {
        callIdx += 1;
        const body = JSON.parse(String(init?.body)) as {
          messages: Array<{ content: string }>;
        };
        const axis = detectAxisFromSystemPrompt(body.messages[0].content);
        const reply = pickFromSingleAxisPrompt(
          body.messages[1].content,
          (_i, count) => (callIdx > 5 && axis === "noise" && count > 1 ? 1 : 0),
        );
        return new Response(
          JSON.stringify({
            choices: [{ message: { content: JSON.stringify(reply) } }],
            usage: { prompt_tokens: 200, completion_tokens: 40, total_tokens: 240 },
          }),
          { status: 200 },
        );
      }),
    });
    expect(driftRes.exitCode).toBe(1);
    expect(driftRes.errorCategory).toBe("non_target_drift");
    expect(driftRes.contrasts.some((c) => (c.allPetsMaxNonTargetDrift ?? 0) > 0)).toBe(true);
    expect([...logs, ...errors].join("\n")).not.toContain(secret);
  });

  it("exits non-zero with safe error category when an axis returns an invalid score", async () => {
    let callIdx = 0;
    const logs: string[] = [];
    const errors: string[] = [];
    const invalidRes = await runIaiAxisCheck({
      env: { IAI_API_KEY: secret },
      log: (s) => logs.push(s),
      errorLog: (s) => errors.push(s),
      fetchImpl: vi.fn(async (_url, init) => {
        callIdx += 1;
        const body = JSON.parse(String(init?.body)) as {
          messages: Array<{ content: string }>;
        };
        const reply = pickFromSingleAxisPrompt(body.messages[1].content, () => 0);
        if (callIdx >= 7) {
          reply["0"] = 99;
        }
        return new Response(
          JSON.stringify({
            choices: [{ message: { content: JSON.stringify(reply) } }],
            usage: { prompt_tokens: 200, completion_tokens: 40, total_tokens: 240 },
          }),
          { status: 200 },
        );
      }),
    });
    expect(invalidRes.exitCode).toBe(1);
    expect(invalidRes.errorCategory).toBe("invalid_score");
    expect([...logs, ...errors].join("\n")).toContain("invalid_score");
    expect([...logs, ...errors].join("\n")).not.toContain(secret);
  });

  it("supports --full --typical and --full --short synthetic scenarios with exact overrides and rejects invalid flag combos", async () => {
    const typical = buildAxisScenarioAnswers("typical");
    const short = buildAxisScenarioAnswers("short");
    const expectedShared = {
      trips: "1",
      sleep: "0",
      exercise: "1",
      area: "1",
      type: "1",
      yard: "0",
      groom: "1",
      patience: "2",
      noise: "2",
      shed: "3",
    };
    expect(typical).toMatchObject({ ...expectedShared, play: "2" });
    expect(short).toMatchObject({ ...expectedShared, play: "0" });
    for (const omitted of ["careCheckup", "skill1", "skill2", "skill4", "skill5"]) {
      expect(typical[omitted]).toBeUndefined();
      expect(short[omitted]).toBeUndefined();
    }

    // Invalid flag combos refuse before network call
    const badFetch = vi.fn();
    const both = await runIaiAxisCheck({
      args: ["--full", "--typical", "--short"],
      env: { IAI_API_KEY: secret },
      fetchImpl: badFetch as unknown as typeof fetch,
      log: () => {},
      errorLog: () => {},
    });
    expect(both.exitCode).toBe(1);
    expect(both.errorCategory).toBe("invalid_scenario_flags");
    expect(badFetch).not.toHaveBeenCalled();

    const noFull = await runIaiAxisCheck({
      args: ["--typical"],
      env: { IAI_API_KEY: secret },
      fetchImpl: badFetch as unknown as typeof fetch,
      log: () => {},
      errorLog: () => {},
    });
    expect(noFull.exitCode).toBe(1);
    expect(noFull.errorCategory).toBe("invalid_scenario_flags");
    expect(badFetch).not.toHaveBeenCalled();

    // Run --full --typical and --full --short offline
    for (const flag of ["--typical", "--short"] as const) {
      const scenarioLogs: string[] = [];
      const res = await runIaiAxisCheck({
        args: ["--full", flag],
        env: { IAI_API_KEY: secret },
        log: (s) => scenarioLogs.push(s),
        errorLog: () => {},
        fetchImpl: vi.fn(async (_url, init) => {
          const body = JSON.parse(String(init?.body)) as {
            messages: Array<{ content: string }>;
          };
          const reply = pickFromSingleAxisPrompt(
            body.messages[1].content,
            (idx, count) => (count > 1 ? idx % count : 0),
          );
          return new Response(
            JSON.stringify({
              choices: [{ message: { content: JSON.stringify(reply) } }],
              usage: { prompt_tokens: 400, completion_tokens: 80, total_tokens: 480 },
            }),
            { status: 200 },
          );
        }),
      });
      expect(res.exitCode).toBe(0);
      expect(res.scenario).toBe(flag === "--typical" ? "typical" : "short");
      expect(res.candidateCount).toBe(FULL_AXIS_SYNTHETIC_COUNT);
      expect(res.top5).toHaveLength(5);
      expect(typeof res.all20Count).toBe("number");
      const out = scenarioLogs.join("\n");
      expect(out).toContain(`full/${res.scenario}`);
      expect(out).toContain("全18隻數：");
      expect(out).toContain("全20隻數：");
      expect(out).toContain("推薦前 5 五項：");
      expect(out).not.toContain(secret);
    }
  });

  it("exits non-zero on rules fallback and prints distribution, all-18 count, and top-5 dimensions in --full", async () => {
    const fallbackRes = await runIaiAxisCheck({
      env: { IAI_API_KEY: secret },
      log: () => {},
      errorLog: () => {},
      fetchImpl: vi.fn(async () => new Response("error", { status: 500 })),
    });
    expect(fallbackRes.exitCode).toBe(1);
    expect(fallbackRes.provider).toBe("rules");

    const fullLogs: string[] = [];
    const expectedBatches = buildSingleAxisBatchPlan({
      answers: AXIS_BASE_ANSWERS,
      petIds: buildFullAxisCandidates(FULL_AXIS_SYNTHETIC_COUNT).map((c) => c.id),
      candidates: toScoreInputs(buildFullAxisCandidates(FULL_AXIS_SYNTHETIC_COUNT)),
      batchSize: SCORE_BATCH_SIZE,
    }).totalBatches;

    const fullRes = await runIaiAxisCheck({
      args: ["--full"],
      env: { IAI_API_KEY: secret },
      log: (s) => fullLogs.push(s),
      errorLog: () => {},
      fetchImpl: vi.fn(async (_url, init) => {
        const body = JSON.parse(String(init?.body)) as {
          messages: Array<{ content: string }>;
        };
        const reply = pickFromSingleAxisPrompt(
          body.messages[1].content,
          (idx, count) => (count > 1 ? idx % count : 0),
        );
        return new Response(
          JSON.stringify({
            choices: [{ message: { content: JSON.stringify(reply) } }],
            usage: { prompt_tokens: 400, completion_tokens: 80, total_tokens: 480 },
          }),
          { status: 200 },
        );
      }),
    });
    expect(fullRes.exitCode).toBe(0);
    expect(fullRes.mode).toBe("full");
    expect(fullRes.candidateCount).toBe(FULL_AXIS_SYNTHETIC_COUNT);
    expect(fullRes.batchCount).toBe(expectedBatches);
    expect(fullRes.requestCap).toBe(expectedBatches * 2);
    expect(fullRes.fetchCalls).toBe(expectedBatches);
    expect(fullRes.top5).toHaveLength(5);
    expect(typeof fullRes.all18Count).toBe("number");
    const out = fullLogs.join("\n");
    expect(out).toContain("分數分布：");
    expect(out).toContain("全18隻數：");
    expect(out).toContain("推薦前 5 五項：");
    expect(out).toContain("五項=[");
    expect(out).not.toContain(secret);
  });
});
