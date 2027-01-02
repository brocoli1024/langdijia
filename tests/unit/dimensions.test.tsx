import { afterEach, describe, expect, it, vi } from "vitest";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { renderToStaticMarkup } from "react-dom/server";
import {
  buildDimensionExplanations,
  buildPetScoreBreakdown,
  parsePetScoreBreakdown,
  parseScoreBreakdownsByPetId,
  type DimensionPetInput,
  type DimensionScores,
} from "../../src/lib/matching/dimensions";
import { rankPets, type Candidate } from "../../src/lib/matching/engine";
import {
  clearMatchScoreCache,
  scoreCandidatesWithAi,
  validateBatchScoreEntries,
  type ScoreCandidateInput,
} from "../../src/server/ai/match-scoring";
import { ScoreDetails } from "../../src/app/match/result/[id]/ScoreDetails";

const createdMatchRows: Array<{ results: string; provider: string; model: string | null }> = [];

const dbPets = [
  {
    id: "pet-a",
    species: "CAT",
    size: "S",
    breed: "米克斯",
    coatColors: '["橘色"]',
    ageMonths: 24,
    energy: 3,
    independence: 4,
    noise: 2,
    friendliness: 4,
    grooming: 2,
    trainability: 4,
    specialNeeds: false,
    childFit: true,
    petFit: null,
    status: "AVAILABLE",
    moderationStatus: "VISIBLE",
    shelter: { city: "台北市", disabledAt: null },
  },
  {
    id: "pet-b",
    species: "DOG",
    size: "M",
    breed: "米克斯",
    coatColors: '["黑色"]',
    ageMonths: 36,
    energy: 4,
    independence: 3,
    noise: 4,
    friendliness: 4,
    grooming: 3,
    trainability: 4,
    specialNeeds: false,
    childFit: true,
    petFit: true,
    status: "AVAILABLE",
    moderationStatus: "VISIBLE",
    shelter: { city: "台北市", disabledAt: null },
  },
  {
    id: "pet-c",
    species: "DOG",
    size: "L",
    breed: "黃金獵犬",
    coatColors: '["黃色"]',
    ageMonths: 48,
    energy: 5,
    independence: 2,
    noise: 4,
    friendliness: 5,
    grooming: 4,
    trainability: 4,
    specialNeeds: false,
    childFit: false,
    petFit: true,
    status: "AVAILABLE",
    moderationStatus: "VISIBLE",
    shelter: { city: "新北市", disabledAt: null },
  },
  {
    id: "pet-d",
    species: "CAT",
    size: "S",
    breed: "三花",
    coatColors: '["白色"]',
    ageMonths: 18,
    energy: 2,
    independence: 4,
    noise: 1,
    friendliness: 3,
    grooming: 2,
    trainability: 3,
    specialNeeds: false,
    childFit: null,
    petFit: null,
    status: "AVAILABLE",
    moderationStatus: "VISIBLE",
    shelter: { city: "台中市", disabledAt: null },
  },
  {
    id: "pet-e",
    species: "CAT",
    size: "M",
    breed: "虎斑",
    coatColors: '["灰色"]',
    ageMonths: 60,
    energy: 3,
    independence: 4,
    noise: 2,
    friendliness: 4,
    grooming: 3,
    trainability: 3,
    specialNeeds: true,
    childFit: true,
    petFit: false,
    status: "AVAILABLE",
    moderationStatus: "VISIBLE",
    shelter: { city: "高雄市", disabledAt: null },
  },
  {
    id: "pet-f",
    species: "DOG",
    size: "S",
    breed: "柴犬",
    coatColors: '["黃色"]',
    ageMonths: 30,
    energy: 3,
    independence: 3,
    noise: 3,
    friendliness: 4,
    grooming: 2,
    trainability: 3,
    specialNeeds: false,
    childFit: true,
    petFit: true,
    status: "AVAILABLE",
    moderationStatus: "VISIBLE",
    shelter: { city: "台南市", disabledAt: null },
  },
];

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
          create: vi.fn(async () => ({ id: "prof-1" })),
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
              return { id: `match-${createdMatchRows.length}` };
            },
          ),
        },
      }),
    ),
  },
}));

const { saveMatch } = await import("../../src/server/save-match");

function makeSampleCandidates(count = 3): {
  enginePets: Candidate[];
  scoreInputs: ScoreCandidateInput[];
} {
  const enginePets: Candidate[] = [];
  const scoreInputs: ScoreCandidateInput[] = [];
  for (let i = 0; i < count; i++) {
    const id = `pet-${i + 1}`;
    enginePets.push({
      id,
      species: i % 2 === 0 ? "CAT" : "DOG",
      size: i === 2 ? "L" : "S",
      breed: "米克斯",
      coatColors: '["橘色"]',
      energy: i === 2 ? 5 : 3,
      independence: i === 0 ? 4 : 2,
      noise: i === 0 ? 1 : 4,
      friendliness: 4,
      grooming: i === 2 ? 4 : 2,
      trainability: 4,
      specialNeeds: false,
      status: "AVAILABLE",
    });
    scoreInputs.push({
      id,
      species: i % 2 === 0 ? "CAT" : "DOG",
      size: i === 2 ? "L" : "S",
      ageMonths: 24 + i * 12,
      energy: i === 2 ? 5 : 3,
      independence: i === 0 ? 4 : 2,
      noise: i === 0 ? 1 : 4,
      friendliness: 4,
      grooming: i === 2 ? 4 : 2,
      trainability: 4,
      specialNeeds: false,
      childFit: i === 0 ? true : i === 1 ? null : false,
      petFit: i === 2 ? true : null,
    });
  }
  return { enginePets, scoreInputs };
}

const samplePet: DimensionPetInput = {
  species: "CAT",
  size: "S",
  ageMonths: 24,
  energy: 3,
  independence: 4,
  noise: 2,
  friendliness: 4,
  grooming: 2,
  trainability: 4,
  specialNeeds: false,
  childFit: true,
  petFit: null,
};

afterEach(() => {
  clearMatchScoreCache();
  createdMatchRows.length = 0;
});

describe("dimensions-054: 5-dimension validation, scoring, and caching", () => {
  it("parses valid 5-dimension arrays, computes exact sums (95, 100), and preserves legacy single-score compatibility without fabricating dimensions", () => {
    const parsed = validateBatchScoreEntries(
      {
        "0": [19, 18, 20, 19, 19],
        "1": [20, 20, 20, 20, 20],
      },
      2,
    );
    expect(parsed).not.toBeNull();
    expect(parsed?.totals.get(0)).toBe(95);
    expect(parsed?.totals.get(1)).toBe(100);
    expect(parsed?.dimensions?.get(0)).toEqual([19, 18, 20, 19, 19]);
    expect(parsed?.dimensions?.get(1)).toEqual([20, 20, 20, 20, 20]);

    // Legacy single-score formats remain valid with dimensions === null
    const legacyDirect = validateBatchScoreEntries({ "0": 88, "1": 72 }, 2);
    expect(legacyDirect?.totals.get(0)).toBe(88);
    expect(legacyDirect?.dimensions).toBeNull();

    const legacyWrappedMap = validateBatchScoreEntries(
      { scores: { "0": 81, "1": 64 } },
      2,
    );
    expect(legacyWrappedMap?.totals.get(1)).toBe(64);
    expect(legacyWrappedMap?.dimensions).toBeNull();

    const legacyArray = validateBatchScoreEntries(
      { scores: [{ i: 0, s: 79 }, { i: 1, s: 91 }] },
      2,
    );
    expect(legacyArray?.totals.get(1)).toBe(91);
    expect(legacyArray?.dimensions).toBeNull();
  });

  it("rejects malformed dimension arrays, wrong lengths, floats, out-of-range values, mixed formats, and all-zero batches", () => {
    // Wrong array length
    expect(validateBatchScoreEntries({ "0": [19, 18, 20, 19] }, 1)).toBeNull();
    expect(
      validateBatchScoreEntries({ "0": [19, 18, 20, 19, 19, 5] }, 1),
    ).toBeNull();
    // Out of range (<0 or >20)
    expect(
      validateBatchScoreEntries({ "0": [21, 18, 20, 19, 19] }, 1),
    ).toBeNull();
    expect(
      validateBatchScoreEntries({ "0": [-1, 18, 20, 19, 19] }, 1),
    ).toBeNull();
    // Floats / non-numbers
    expect(
      validateBatchScoreEntries({ "0": [19.5, 18, 20, 19, 19] }, 1),
    ).toBeNull();
    expect(
      validateBatchScoreEntries({ "0": ["19", 18, 20, 19, 19] }, 1),
    ).toBeNull();
    expect(
      validateBatchScoreEntries({ "0": [null, 18, 20, 19, 19] }, 1),
    ).toBeNull();
    // Missing or extra keys
    expect(
      validateBatchScoreEntries({ "0": [19, 18, 20, 19, 19] }, 2),
    ).toBeNull();
    expect(
      validateBatchScoreEntries(
        { "0": [19, 18, 20, 19, 19], "2": [18, 18, 18, 18, 18] },
        2,
      ),
    ).toBeNull();
    // Mixed array and legacy single integer
    expect(
      validateBatchScoreEntries(
        { "0": [19, 18, 20, 19, 19], "1": 88 },
        2,
      ),
    ).toBeNull();
    // All-zero batch
    expect(
      validateBatchScoreEntries(
        { "0": [0, 0, 0, 0, 0], "1": [0, 0, 0, 0, 0] },
        2,
      ),
    ).toBeNull();
  });

  it("ranks strictly by server sum, caps hard conflicts at 45 independently, and caches/shares dimensions without leaking locale text", async () => {
    const { enginePets, scoreInputs } = makeSampleCandidates(3);
    const answers = { hours: "1", play: "1", area: "1", experience: "1", allergy: "0" };
    const zhRanked = rankPets(answers, enginePets, {}, "zh-TW").map((r) => ({
      ...r,
      hard: r.petId === "pet-3",
      reasons: [`ZH_REASON_${r.petId}`],
    }));
    const enRanked = rankPets(answers, enginePets, {}, "en").map((r) => ({
      ...r,
      hard: r.petId === "pet-3",
      reasons: [`EN_REASON_${r.petId}`],
    }));

    const lineToPetId = (payload: string) => {
      // Shuffled deterministically; map index by compact traits
      const map = new Map<number, string>();
      const lines = payload.split("\n").slice(1, -1);
      for (const line of lines) {
        const idx = Number(line.split(" ")[0]);
        if (line.includes("硬衝突")) map.set(idx, "pet-3");
        else if (line.includes("狗")) map.set(idx, "pet-2");
        else map.set(idx, "pet-1");
      }
      return map;
    };

    let calls = 0;
    const provider = {
      score: async (payload: string) => {
        calls += 1;
        await new Promise((r) => setTimeout(r, 15));
        const idxMap = lineToPetId(payload);
        const out: Record<string, DimensionScores> = {};
        for (const [idx, petId] of idxMap) {
          if (petId === "pet-1") out[String(idx)] = [19, 18, 20, 19, 19]; // 95
          else if (petId === "pet-2") out[String(idx)] = [20, 20, 20, 20, 20]; // 100
          else out[String(idx)] = [18, 17, 19, 18, 18]; // raw 90 -> capped 45
        }
        return out;
      },
    };

    const [zhRes, enRes] = await Promise.all([
      scoreCandidatesWithAi({
        answers,
        baseRanked: zhRanked,
        candidates: scoreInputs,
        provider,
        options: { batchSize: 3, cacheTtlMs: 5000 },
      }),
      scoreCandidatesWithAi({
        answers,
        baseRanked: enRanked,
        candidates: scoreInputs,
        provider,
        options: { batchSize: 3, cacheTtlMs: 5000 },
      }),
    ]);

    expect(calls).toBe(1);
    expect(zhRes.provider).toBe("llm");
    expect(enRes.provider).toBe("llm");
    expect(enRes.cacheHit).toBe(true);

    // Ranking order: pet-2 (100), pet-1 (95), pet-3 (45 hard-capped from 90)
    expect(zhRes.rankings.map((r) => [r.petId, r.fitScore])).toEqual([
      ["pet-2", 100],
      ["pet-1", 95],
      ["pet-3", 45],
    ]);
    expect(zhRes.dimensionsById?.get("pet-1")).toEqual([19, 18, 20, 19, 19]);
    expect(zhRes.dimensionsById?.get("pet-3")).toEqual([18, 17, 19, 18, 18]);

    // In-flight sharing keeps locale-specific reasons isolated
    expect(zhRes.rankings[0].reasons[0]).toBe("ZH_REASON_pet-2");
    expect(enRes.rankings[0].reasons[0]).toBe("EN_REASON_pet-2");

    // Mutating returned map/array must not corrupt cache
    const mutable = zhRes.dimensionsById!.get("pet-1") as unknown as number[];
    mutable[0] = 0;

    const cached = await scoreCandidatesWithAi({
      answers,
      baseRanked: zhRanked,
      candidates: scoreInputs,
      provider,
      options: { batchSize: 3, cacheTtlMs: 5000 },
    });
    expect(cached.cacheHit).toBe(true);
    expect(calls).toBe(1);
    expect(cached.dimensionsById?.get("pet-1")).toEqual([19, 18, 20, 19, 19]);
  });

  it("does not fabricate dimensions when batches mix legacy single-score format with dimension arrays", async () => {
    const { enginePets, scoreInputs } = makeSampleCandidates(2);
    const baseRanked = rankPets({ hours: "1" }, enginePets);
    let call = 0;
    const res = await scoreCandidatesWithAi({
      answers: { hours: "1" },
      baseRanked,
      candidates: scoreInputs,
      options: { batchSize: 1, maxConcurrency: 1, useCache: false },
      provider: {
        score: async () => {
          call += 1;
          return call === 1 ? { "0": [18, 18, 18, 18, 18] } : { "0": 82 };
        },
      },
    });
    expect(res.provider).toBe("llm");
    expect(res.dimensionsById).toBeNull();
  });
});

describe("dimensions-054: persistence via saveMatch and strict snapshot parsing", () => {
  it("stores breakdowns only for recommended top 5 outside explainMatches, and omits them for rules or legacy single-score", async () => {
    const answers = {
      hours: "1",
      play: "1",
      area: "1",
      experience: "1",
      allergy: "0",
      noise: "2",
      kids: "1",
      other: "1",
    };

    // 1. LLM 5-dimension scoring + omni explainMatches (which does not return breakdown fields)
    await saveMatch("user-1", answers, false, {
      scoringModel: "Furen-omni",
      scoringOptions: { batchSize: 6, useCache: false },
      scoringProvider: {
        score: async (payload) => {
          const lines = payload.split("\n").slice(1, -1);
          const out: Record<string, DimensionScores> = {};
          lines.forEach((line, pos) => {
            const idx = line.split(" ")[0];
            if (line.includes("硬衝突")) {
              out[idx] = [18, 17, 19, 18, 18];
            } else {
              const d = 16 + (pos % 5);
              out[idx] = [d, 18, 19, 19, 19];
            }
          });
          return out;
        },
      },
      explainModel: "Furen-omni",
      explainProvider: {
        mode: "omni",
        explain: async (payload) => {
          const parsed = JSON.parse(payload) as {
            candidates: Array<{ id: string }>;
          };
          const tips = [
            "過去在收容所等餐或休息時有哪些固定習慣？",
            "遇到陌生訪客時通常會主動靠近還是先觀察？",
            "平時在室內偏愛高處休息還是跟人互動？",
            "過去刷毛或清潔耳朵時的接受度如何？",
            "短暫獨處時有哪些讓人安心的日常表現？",
          ];
          const reasons = [
            "互動步調穩健，適合建立固定作息。",
            "親人表現明顯，下班後容易培養信任。",
            "個性偏獨立，安排好休息角落就能自在適應。",
            "日常照護節奏清楚，見面時可再觀察偏好。",
            "整體適應彈性不錯，建議先安排近距離互動。",
          ];
          return {
            overallSummary: "建議見面時觀察毛孩放鬆程度與互動反應，最終領養由收容所人員決定。",
            speciesAdvice: "請依實際相處表現與照護安排綜合評估。",
            pets: parsed.candidates.map((c, idx) => ({
              id: c.id,
              reason: reasons[idx % reasons.length],
              tip: tips[idx % tips.length],
            })),
          };
        },
      },
    });

    const llmRow = createdMatchRows[0];
    expect(llmRow.provider).toBe("llm");
    const llmParsed = JSON.parse(llmRow.results) as {
      rankings: Array<{ petId: string; fitScore: number; hard: boolean }>;
      scoreBreakdowns?: Record<string, unknown>;
    };
    expect(llmParsed.rankings).toHaveLength(5);
    expect(llmParsed.scoreBreakdowns).toBeDefined();
    expect(Object.keys(llmParsed.scoreBreakdowns!)).toHaveLength(5);

    const validatedMap = parseScoreBreakdownsByPetId(
      llmRow.results,
      llmParsed.rankings,
    );
    expect(validatedMap.size).toBe(5);
    for (const item of llmParsed.rankings) {
      const bd = validatedMap.get(item.petId);
      expect(bd).toBeDefined();
      expect(bd?.finalScore).toBe(item.fitScore);
    }

    // 2. Rules fallback must NOT fabricate scoreBreakdowns
    await saveMatch("user-1", answers, false, {
      scoringOptions: { batchSize: 6, useCache: false },
      scoringProvider: undefined,
      explainProvider: undefined,
    });
    const rulesRow = createdMatchRows[1];
    expect(rulesRow.provider).toBe("rules");
    expect(JSON.parse(rulesRow.results).scoreBreakdowns).toBeUndefined();
    expect(parseScoreBreakdownsByPetId(rulesRow.results).size).toBe(0);

    // 3. Legacy single-score AI run must NOT fabricate scoreBreakdowns
    await saveMatch("user-1", answers, false, {
      scoringOptions: { batchSize: 6, useCache: false },
      scoringProvider: {
        score: async (payload) => {
          const lines = payload.split("\n").slice(1, -1);
          const out: Record<string, number> = {};
          for (const line of lines) {
            out[line.split(" ")[0]] = 84;
          }
          return out;
        },
      },
      explainProvider: undefined,
    });
    const singleScoreRow = createdMatchRows[2];
    expect(JSON.parse(singleScoreRow.results).scoreBreakdowns).toBeUndefined();
    expect(parseScoreBreakdownsByPetId(singleScoreRow.results).size).toBe(0);
  });

  it("rejects tampered, mismatched, rules-labeled, and legacy snapshots", () => {
    const valid = buildPetScoreBreakdown({
      petId: "pet-1",
      dimensions: [19, 18, 20, 19, 19],
      hard: false,
      answers: { hours: "1", play: "1", area: "1", noise: "2", allergy: "0" },
      pet: samplePet,
    });
    expect(parsePetScoreBreakdown(valid)).not.toBeNull();
    // Tampered sum
    expect(parsePetScoreBreakdown({ ...valid, rawTotal: 99, finalScore: 99 })).toBeNull();
    // Mismatched fitScore against ranking
    expect(parsePetScoreBreakdown(valid, { petId: "pet-1", fitScore: 90 })).toBeNull();
    // Mismatched petId
    expect(parsePetScoreBreakdown(valid, { petId: "pet-2" })).toBeNull();
    // Unknown answer key
    expect(
      parsePetScoreBreakdown({
        ...valid,
        answersSnapshot: { ...valid.answersSnapshot, secret: 1 },
      }),
    ).toBeNull();
    // Invalid pet trait
    expect(
      parsePetScoreBreakdown({
        ...valid,
        petSnapshot: { ...valid.petSnapshot, noise: 6 },
      }),
    ).toBeNull();
    // Invalid hard-conflict cap flag
    expect(parsePetScoreBreakdown({ ...valid, hard: true })).toBeNull();
    // Rules-provider record with injected scoreBreakdowns must be ignored
    const rulesSpoof = JSON.stringify({
      scoringProvider: "rules",
      rankings: [{ petId: "pet-1", fitScore: 95, hard: false }],
      scoreBreakdowns: { "pet-1": valid },
    });
    expect(parseScoreBreakdownsByPetId(rulesSpoof).size).toBe(0);
    // Legacy record without scoringProvider must be ignored
    const legacy = JSON.stringify({
      provider: "llm",
      rankings: [{ petId: "pet-1", fitScore: 95, hard: false }],
    });
    expect(parseScoreBreakdownsByPetId(legacy).size).toBe(0);
  });
});

describe("dimensions-054: bilingual evidence, noise direction, unknown vs known gap, and ScoreDetails UI", () => {
  it("handles noise direction correctly, treats unknown as to-confirm (never incompatible), and avoids claiming definitive AI causes", () => {
    // Low pet noise (1) + quiet preference + low tolerance => aligned, no mismatch
    const quietAligned = buildPetScoreBreakdown({
      petId: "cat-quiet",
      dimensions: [20, 20, 20, 20, 20],
      hard: false,
      answers: { hours: "2", play: "2", area: "2", noise: "0", quiet: "1", allergy: "0", groom: "2", kids: "0", other: "0" },
      pet: { ...samplePet, species: "CAT", noise: 1 },
    });
    const alignedRows = buildDimensionExplanations(quietAligned, false);
    expect(alignedRows[2].kind).toBe("aligned");
    expect(alignedRows[2].possibleIssue).toBeNull();

    // High pet noise (5) + quiet preference => known gap
    const noisyMismatch = buildPetScoreBreakdown({
      petId: "dog-loud",
      dimensions: [20, 18, 12, 20, 20],
      hard: false,
      answers: { hours: "2", play: "1", area: "1", noise: "0", quiet: "1", allergy: "0", groom: "2", kids: "0", other: "0" },
      pet: { ...samplePet, species: "DOG", noise: 5 },
    });
    const noisyRows = buildDimensionExplanations(noisyMismatch, true);
    expect(noisyRows[2].kind).toBe("known_gap");
    expect(noisyRows[2].possibleIssue).toContain("5/5");

    // Low pet noise (1) + high tolerance (4) + AI deducted 1 => NOT known_gap, cautions it's not a definitive cause
    const quietHighTol = buildPetScoreBreakdown({
      petId: "cat-tol",
      dimensions: [20, 20, 19, 20, 20],
      hard: false,
      answers: { hours: "2", play: "2", area: "2", noise: "4", quiet: "0", allergy: "0", groom: "2", kids: "0", other: "0" },
      pet: { ...samplePet, species: "CAT", noise: 1 },
    });
    const tolRows = buildDimensionExplanations(quietHighTol, false);
    expect(tolRows[2].kind).toBe("needs_confirm");
    expect(tolRows[2].possibleIssue).toContain("未顯示單一確定原因");

    // Unknown childFit/petFit with kids=1, other=1 => needs_confirm, explicitly not treated as incompatible
    const unknownFit = buildPetScoreBreakdown({
      petId: "cat-unk",
      dimensions: [20, 17, 20, 18, 18],
      hard: false,
      answers: { kids: "1", other: "1", allergy: "2", play: "0" },
      pet: { ...samplePet, species: "CAT", energy: 5, grooming: 1, childFit: null, petFit: null },
    });
    const unkRows = buildDimensionExplanations(unknownFit, false);
    expect(unkRows[4].kind).toBe("needs_confirm");
    expect(unkRows[4].basis.join(" ")).toContain("未知");
    expect(unkRows[4].suggestion).toContain("不視為不相容");
    // Severe allergy never claims low grooming = hypoallergenic
    expect(unkRows[3].possibleIssue).toContain("請勿依梳理需求高低推測是否低敏");
    // Cat activity suggestion never suggests walking outdoors
    expect(unkRows[1].suggestion).not.toContain("牽繩散步");
    expect(unkRows[1].suggestion).toContain("室內");
  });

  it("renders native details/summary in ZH and EN for 95 (-5), 100, hard-conflict cap, and hides invalid snapshots", () => {
    // 95 (-5) in ZH
    const bd95 = buildPetScoreBreakdown({
      petId: "pet-95",
      dimensions: [19, 18, 20, 19, 19],
      hard: false,
      answers: { hours: "1", play: "1", area: "1", noise: "2", allergy: "0", groom: "1", kids: "0", other: "0" },
      pet: samplePet,
    });
    const html95Zh = renderToStaticMarkup(<ScoreDetails breakdown={bd95} en={false} />);
    expect(html95Zh).toContain("<details");
    expect(html95Zh).toContain("<summary");
    expect(html95Zh).toContain("為什麼是 95%？");
    expect(html95Zh).toContain("19 + 18 + 20 + 19 + 19 = 95 / 100");
    expect(html95Zh).toContain("距滿分差 5 分");
    expect(html95Zh).toContain("19/20");
    expect(html95Zh).toContain("-2");
    expect(html95Zh).toContain("不是領養成功機率");

    // 100 in EN
    const bd100 = buildPetScoreBreakdown({
      petId: "pet-100",
      dimensions: [20, 20, 20, 20, 20],
      hard: false,
      answers: { hours: "2", play: "2", area: "2", noise: "3", allergy: "0", groom: "2", kids: "0", other: "0" },
      pet: samplePet,
    });
    const html100En = renderToStaticMarkup(<ScoreDetails breakdown={bd100} en={true} />);
    expect(html100En).toContain("Why 100%?");
    expect(html100En).toContain("20 + 20 + 20 + 20 + 20 = 100 / 100");
    expect(html100En).toContain("(no deductions)");
    expect(html100En).toContain("not adoption success probability");

    // Hard conflict capped from 90 to 45
    const bdCap = buildPetScoreBreakdown({
      petId: "pet-cap",
      dimensions: [18, 17, 19, 18, 18],
      hard: true,
      answers: { allergy: "2", hours: "1", area: "1" },
      pet: { ...samplePet, grooming: 5 },
    });
    const htmlCapZh = renderToStaticMarkup(<ScoreDetails breakdown={bdCap} en={false} />);
    expect(htmlCapZh).toContain("為什麼是 45%？");
    expect(htmlCapZh).toContain("硬衝突封頂：原始合計 90 分，上限調整為 45%。");
    expect(htmlCapZh).toContain("重度過敏搭配高梳理需求");

    // Hard conflict NOT capped when raw sum <= 45
    const bdLowHard = buildPetScoreBreakdown({
      petId: "pet-low-hard",
      dimensions: [8, 8, 8, 8, 8],
      hard: true,
      answers: { allergy: "2" },
      pet: { ...samplePet, grooming: 5 },
    });
    const htmlLowEn = renderToStaticMarkup(<ScoreDetails breakdown={bdLowHard} en={true} />);
    expect(htmlLowEn).toContain("Why 40%?");
    expect(htmlLowEn).toContain("within the cap");

    // Invalid snapshot renders empty
    const broken = { ...bd95, rawTotal: 100 } as typeof bd95;
    expect(renderToStaticMarkup(<ScoreDetails breakdown={broken} en={false} />)).toBe("");
  });

  it("keeps conflicts, warnings, and suggestions visible on 20/20 scores across all 5 dimensions without altering scores", () => {
    // Household: kids=1 + childFit=false at 20/20
    const bdKidsConflict = buildPetScoreBreakdown({
      petId: "pet-kids-conflict",
      dimensions: [20, 20, 20, 20, 20],
      hard: false,
      answers: {
        hours: "2",
        play: "2",
        area: "2",
        noise: "3",
        quiet: "0",
        allergy: "0",
        groom: "2",
        kids: "1",
        other: "0",
      },
      pet: { ...samplePet, noise: 2, childFit: false, petFit: true },
    });
    const kidsRows = buildDimensionExplanations(bdKidsConflict, false);
    expect(kidsRows[4].score).toBe(20);
    expect(kidsRows[4].deduction).toBe(0);
    expect(kidsRows[4].kind).toBe("known_gap");
    expect(kidsRows[4].possibleIssue).toContain("與幼兒不相容");
    expect(kidsRows[4].suggestion).toContain("安全界線");
    // Unrelated clean dimensions remain aligned with no risk fields
    expect(kidsRows[0].kind).toBe("aligned");
    expect(kidsRows[0].possibleIssue).toBeNull();
    expect(kidsRows[0].suggestion).toBeNull();

    // Actual ScoreDetails SSR: ZH
    const htmlKidsZh = renderToStaticMarkup(
      <ScoreDetails breakdown={bdKidsConflict} en={false} />,
    );
    expect(htmlKidsZh).toContain("為什麼是 100%？");
    expect(htmlKidsZh).toContain("五項分項分數由 AI 提供");
    expect(htmlKidsZh).toContain("系統依問卷及毛孩紀錄對照產生");
    expect(htmlKidsZh).toContain("非模型回傳的確切原因");
    expect(htmlKidsZh).toContain("score-dim-row kind-known_gap");
    expect(htmlKidsZh).toContain("已知差異");
    expect(htmlKidsZh).toContain("AI 此項給予 20/20（未扣分）");
    expect(htmlKidsZh).toContain("與幼兒不相容");
    expect(htmlKidsZh).toContain("可能適應問題（系統對照）：");
    expect(htmlKidsZh).toContain("可行建議（系統對照）：");
    expect(htmlKidsZh).not.toContain("score-dim-deduction");

    // Actual ScoreDetails SSR: EN
    const htmlKidsEn = renderToStaticMarkup(
      <ScoreDetails breakdown={bdKidsConflict} en={true} />,
    );
    expect(htmlKidsEn).toContain("Why 100%?");
    expect(htmlKidsEn).toContain("Dimension scores are provided by AI.");
    expect(htmlKidsEn).toContain("not exact reasons returned by the model");
    expect(htmlKidsEn).toContain("Known gap");
    expect(htmlKidsEn).toContain("AI scored this dimension 20/20 (no deduction)");
    expect(htmlKidsEn).toContain("not compatible with young children");
    expect(htmlKidsEn).toContain("Possible adjustment (system check):");
    expect(htmlKidsEn).toContain("Suggestion (system check):");
    expect(htmlKidsEn).not.toContain("score-dim-deduction");

    // Household: unknown compatibility at 20/20 retains suggestion, not marked incompatible
    const bdUnknownFit = buildPetScoreBreakdown({
      petId: "pet-unk-full",
      dimensions: [20, 20, 20, 20, 20],
      hard: false,
      answers: {
        hours: "2",
        play: "2",
        area: "2",
        noise: "3",
        quiet: "0",
        allergy: "0",
        groom: "2",
        kids: "1",
        other: "1",
      },
      pet: { ...samplePet, noise: 2, childFit: null, petFit: null },
    });
    const htmlUnkZh = renderToStaticMarkup(
      <ScoreDetails breakdown={bdUnknownFit} en={false} />,
    );
    expect(htmlUnkZh).toContain("score-dim-row kind-needs_confirm");
    expect(htmlUnkZh).toContain("待確認");
    expect(htmlUnkZh).toContain("兒童相處評估為未知（不視為不相容）");
    expect(htmlUnkZh).toContain("其他寵物相處評估為未知（不視為不相容）");
    expect(htmlUnkZh).toContain("可行建議（系統對照）：");
    expect(htmlUnkZh).not.toContain("score-dim-full-warning");
    expect(htmlUnkZh).not.toContain("score-dim-deduction");

    // Household: mixed conflict (childFit=false) + unknown (petFit=null) at 20/20
    const bdMixed = buildPetScoreBreakdown({
      petId: "pet-mixed-full",
      dimensions: [20, 20, 20, 20, 20],
      hard: false,
      answers: {
        hours: "2",
        play: "2",
        area: "2",
        noise: "3",
        allergy: "0",
        groom: "2",
        kids: "1",
        other: "1",
      },
      pet: { ...samplePet, noise: 2, childFit: false, petFit: null },
    });
    const htmlMixedEn = renderToStaticMarkup(
      <ScoreDetails breakdown={bdMixed} en={true} />,
    );
    expect(htmlMixedEn).toContain("score-dim-row kind-mixed");
    expect(htmlMixedEn).toContain("Gap &amp; to confirm");
    expect(htmlMixedEn).toContain("not compatible with young children");
    expect(htmlMixedEn).toContain("not treated as incompatible");

    // Other 4 dimensions at 20/20 with known gaps must also stay known_gap with issue & suggestion
    const bdAllConflicts = buildPetScoreBreakdown({
      petId: "pet-all-conflicts",
      dimensions: [20, 20, 20, 20, 20],
      hard: false,
      answers: {
        hours: "0",
        play: "0",
        area: "1",
        noise: "0",
        quiet: "1",
        allergy: "2",
        groom: "0",
        kids: "1",
        other: "0",
      },
      pet: {
        ...samplePet,
        independence: 1,
        energy: 5,
        noise: 5,
        grooming: 3,
        childFit: false,
        petFit: true,
      },
    });
    const allConflictRows = buildDimensionExplanations(bdAllConflicts, false);
    for (const row of allConflictRows) {
      expect(row.score).toBe(20);
      expect(row.deduction).toBe(0);
      expect(row.kind).toBe("known_gap");
      expect(row.possibleIssue).toBeTruthy();
      expect(row.suggestion).toBeTruthy();
    }

    // Normal 100/100 without risk or unknowns shows no deductions, warnings, issues, or suggestions
    const bdClean100 = buildPetScoreBreakdown({
      petId: "pet-clean-100",
      dimensions: [20, 20, 20, 20, 20],
      hard: false,
      answers: {
        hours: "2",
        play: "2",
        area: "2",
        noise: "3",
        quiet: "0",
        allergy: "0",
        groom: "2",
        kids: "0",
        other: "0",
      },
      pet: { ...samplePet, noise: 2, childFit: true, petFit: true },
    });
    const htmlCleanZh = renderToStaticMarkup(
      <ScoreDetails breakdown={bdClean100} en={false} />,
    );
    expect(htmlCleanZh).not.toContain("score-dim-deduction");
    expect(htmlCleanZh).not.toContain("score-dim-full-warning");
    expect(htmlCleanZh).not.toContain("可能適應問題（系統對照）：");
    expect(htmlCleanZh).not.toContain("可行建議（系統對照）：");
    expect(htmlCleanZh).toContain("（未扣分）");

    // CSS rule scoping check: .match-copy ul must not override .score-dim-list
    const cssPath = resolve(
      process.cwd(),
      "src/app/match/result/[id]/result.css",
    );
    const css = readFileSync(cssPath, "utf8");
    expect(css).not.toMatch(/\.match-copy\s+ul\s*\{/);
    expect(css).toMatch(/\.match-copy\s*>\s*section\s+ul\s*\{/);
  });

  it("persists diversityComparisonCount via saveMatch while preserving all original fitScores, full allRankings, and scoreBreakdowns", async () => {
    const sevenPets = Array.from({ length: 7 }, (_, i) => ({
      id: `cmp-pet-${i + 1}`,
      species: "CAT",
      size: "S",
      breed: "米克斯",
      coatColors: '["橘色"]',
      ageMonths: 24,
      energy: 2,
      independence: 4,
      noise: 1,
      friendliness: 4,
      grooming: 2,
      trainability: 4,
      specialNeeds: false,
      childFit: true,
      petFit: true,
      status: "AVAILABLE",
      moderationStatus: "VISIBLE",
      shelter: { city: "台北市", disabledAt: null },
    }));
    const dbMod = await import("@/server/db");
    vi.mocked(dbMod.db.pet.findMany).mockResolvedValueOnce(sevenPets as never);
    createdMatchRows.length = 0;

    const answers = {
      hours: "2",
      play: "2",
      area: "2",
      experience: "1",
      allergy: "0",
      kids: "0",
      other: "0",
    };

    await saveMatch("user-cmp", answers, false, {
      scoringModel: "Furen-omni",
      scoringOptions: { batchSize: 10, useCache: false },
      scoringProvider: {
        mode: "legacy",
        score: async (payload: string) => {
          const petLines = payload.split("\n").filter((l) => /^\d+\s/.test(l));
          const out: Record<string, [number, number, number, number, number]> = {};
          petLines.forEach((_, idx) => {
            if (idx < 5) out[String(idx)] = [19, 19, 19, 19, 19];
            else if (idx === 5) out[String(idx)] = [20, 18, 19, 19, 18];
            else out[String(idx)] = [19, 18, 19, 19, 18];
          });
          return out;
        },
      },
      explainModel: "Furen-omni",
      explainProvider: {
        mode: "omni",
        explain: async (payload: string) => {
          const parsed = JSON.parse(payload) as {
            candidates: Array<{ id: string }>;
          };
          const tips = [
            "過去在收容所等餐或休息時有哪些固定習慣？",
            "遇到陌生訪客時通常會主動靠近還是先觀察？",
            "平時在室內偏愛高處休息還是跟人互動？",
            "過去刷毛或清潔耳朵時的接受度如何？",
            "短暫獨處時有哪些讓人安心的日常表現？",
          ];
          const reasons = [
            "互動步調穩健，適合建立固定作息。",
            "親人表現明顯，下班後容易培養信任。",
            "個性偏獨立，安排好休息角落就能自在適應。",
            "日常照護節奏清楚，見面時可再觀察偏好。",
            "整體適應彈性不錯，建議先安排近距離互動。",
          ];
          return {
            overallSummary: "建議見面時觀察毛孩放鬆程度與互動反應，最終領養由收容所人員決定。",
            speciesAdvice: "請依實際相處表現與照護安排綜合評估。",
            pets: parsed.candidates.map((c, idx) => ({
              id: c.id,
              reason: reasons[idx % reasons.length],
              tip: tips[idx % tips.length],
            })),
          };
        },
      },
    });

    expect(createdMatchRows).toHaveLength(1);
    const saved = JSON.parse(createdMatchRows[0].results) as {
      rankings: Array<{ petId: string; fitScore: number; dimensionSignature?: string }>;
      allRankings: Array<{ petId: string; fitScore: number; hard: boolean }>;
      rotation: {
        comparisonAdded: boolean;
        diversityComparisonCount?: number;
      };
      scoreBreakdowns: Record<string, unknown>;
    };
    expect(saved.rotation.comparisonAdded).toBe(false);
    expect(saved.rotation.diversityComparisonCount).toBe(2);
    expect(saved.rankings).toHaveLength(5);
    expect(saved.rankings.map((r) => r.fitScore)).toEqual([95, 95, 95, 94, 93]);
    expect(saved.rankings.every((r) => !("dimensionSignature" in r))).toBe(true);
    expect(saved.allRankings).toHaveLength(7);
    expect(saved.allRankings.map((r) => r.fitScore)).toEqual([
      95, 95, 95, 95, 95, 94, 93,
    ]);
    expect(Object.keys(saved.scoreBreakdowns)).toHaveLength(5);

    const { parseRotationMeta } = await import("../../src/lib/matching/rotation");
    const parsedMeta = parseRotationMeta(createdMatchRows[0].results);
    expect(parsedMeta?.diversityComparisonCount).toBe(2);
    expect(parsedMeta?.comparisonAdded).toBe(false);

    // Result page conditionally discloses diversity comparison in zh/en without altering legacy comparisonAdded
    const pageSource = readFileSync(
      resolve(process.cwd(), "src/app/match/result/[id]/page.tsx"),
      "utf8",
    );
    expect(pageSource).toContain("rotation?.comparisonAdded");
    expect(pageSource).toContain("rotation?.diversityComparisonCount");
    expect(pageSource).toContain("3 分內");
    expect(pageSource).toContain("within 3 points");
    expect(pageSource).toContain("所有配對結果");
    expect(pageSource).toContain("All match results");
  });
});
