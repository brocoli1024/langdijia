import { afterEach, describe, expect, it, vi } from "vitest";
import type { Answers } from "../../src/features/forms/fields";
import { lifestyleGroups } from "../../src/features/forms/lifestyle";
import {
  SINGLE_AXIS_SYSTEM_PROMPTS,
  buildPetAxisRubrics,
  computeAxisRubricItemKey,
  validateSingleAxisBatchChoices,
  type SingleAxisRubricItem,
} from "../../src/lib/matching/axis-rubric";
import {
  DIMENSION_IDS,
  type DimensionId,
  type DimensionPetInput,
} from "../../src/lib/matching/dimensions";
import { rankPets, type Candidate } from "../../src/lib/matching/engine";
import {
  ORDINAL_LIFESTYLE_SPECS,
  getAdjacentOrdinalPairs,
  readExplicitMoneyIndex,
  satisfiesWorstCaseMonotonicity,
} from "../../src/lib/matching/ordered-rubric";
import { clearMatchScoreCache } from "../../src/server/ai/match-scoring";
import * as matchScoring from "../../src/server/ai/match-scoring";
import {
  AXIS_BASE_ANSWERS,
  FULL_AXIS_SYNTHETIC_COUNT,
  buildAxisScenarioAnswers,
  buildFullAxisCandidates,
} from "../../scripts/test-iai-axis";
import {
  buildOrdinalProbeOrder,
  runIaiOrdinalCheck,
} from "../../scripts/test-iai-ordinal";

function detectAxisFromSystemPrompt(systemPrompt: string): DimensionId | null {
  for (const axis of DIMENSION_IDS) {
    if (systemPrompt.startsWith(SINGLE_AXIS_SYSTEM_PROMPTS[axis])) {
      return axis;
    }
  }
  return null;
}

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

function omitKey(answers: Answers, key: string): Answers {
  const out: Answers = { ...answers };
  delete out[key];
  return out;
}

afterEach(() => {
  clearMatchScoreCache();
});

describe("ordinal-058 AC1: 11 ordinal lifestyle field inventory & money=0 unknown", () => {
  it("matches all 11 ordinal fields and option counts in src/features/forms/lifestyle.ts", () => {
    const fieldMap = new Map(
      lifestyleGroups.flatMap((g) => g.fields).map((f) => [f.key, f]),
    );
    expect(ORDINAL_LIFESTYLE_SPECS.map((s) => s.key)).toEqual([
      "hours",
      "trips",
      "exercise",
      "play",
      "area",
      "groom",
      "patience",
      "noise",
      "shed",
      "money",
      "allergy",
    ]);
    for (const spec of ORDINAL_LIFESTYLE_SPECS) {
      const field = fieldMap.get(spec.key);
      expect(field?.values).toBeDefined();
      const expectedTotal =
        spec.orderedValues.length + (spec.unknownValues?.length ?? 0);
      expect(field!.values!.length).toBe(expectedTotal);
    }
    expect(readExplicitMoneyIndex({ money: "0" })).toBeUndefined();
    expect(readExplicitMoneyIndex({})).toBeUndefined();
    expect(readExplicitMoneyIndex({ money: "1" })).toBe(1);
    expect(readExplicitMoneyIndex({ money: "2" })).toBe(2);
  });

  it("reproduces 小島丸-like case (grooming=1, trainability=1, short play) with identical canonical care rubric across groom 0/1/2", () => {
    const typicalShort = buildAxisScenarioAnswers("short");
    const pet: DimensionPetInput = {
      species: "CAT",
      size: "S",
      ageMonths: 24,
      energy: 2,
      independence: 4,
      noise: 1,
      friendliness: 4,
      grooming: 1,
      trainability: 1,
      specialNeeds: false,
      childFit: true,
      petFit: true,
    };

    const g0 = buildPetAxisRubrics({ ...typicalShort, groom: "0" }, "p", pet, false).axes[3];
    const g1 = buildPetAxisRubrics({ ...typicalShort, groom: "1" }, "p", pet, false).axes[3];
    const g2 = buildPetAxisRubrics({ ...typicalShort, groom: "2" }, "p", pet, false).axes[3];

    expect(g0).toEqual(g1);
    expect(g1).toEqual(g2);
    expect(computeAxisRubricItemKey(g0)).toBe(computeAxisRubricItemKey(g1));
    expect(computeAxisRubricItemKey(g1)).toBe(computeAxisRubricItemKey(g2));
  });

  it("treats money=0 (undecided) identically to unanswered money and never treats it as a conflict or worse than under NT$3,000", () => {
    const typicalShort = buildAxisScenarioAnswers("short");
    const highCarePet: DimensionPetInput = {
      species: "DOG",
      size: "M",
      ageMonths: 36,
      energy: 3,
      independence: 4,
      noise: 2,
      friendliness: 4,
      grooming: 4,
      trainability: 3,
      specialNeeds: true,
      childFit: true,
      petFit: true,
    };
    const m0 = buildPetAxisRubrics({ ...typicalShort, money: "0" }, "p", highCarePet, false).axes[3];
    const mUnset = buildPetAxisRubrics(omitKey(typicalShort, "money"), "p", highCarePet, false).axes[3];
    const m1 = buildPetAxisRubrics({ ...typicalShort, money: "1" }, "p", highCarePet, false).axes[3];
    const m2 = buildPetAxisRubrics({ ...typicalShort, money: "2" }, "p", highCarePet, false).axes[3];

    expect(m0).toEqual(mUnset);
    expect(m0.options[0].score).toBeLessThan(20);
    // typicalShort has groom=1 on grooming=4 (known gap) combined with money=0 (unconfirmed) => "mixed"
    expect(m0.options[0].kind).toBe("mixed");
    expect(m0.options[0].reasonZh).toContain("不視為衝突");
    expect(satisfiesWorstCaseMonotonicity(m1.options.map((o) => o.score), m2.options.map((o) => o.score))).toBe(true);
    // Undecided (unknown) must not be penalized harder than explicit <NT$3,000
    expect(Math.max(...m0.options.map((o) => o.score))).toBeGreaterThanOrEqual(
      Math.max(...m1.options.map((o) => o.score)),
    );

    // Same parity in rule-engine rankPets
    const cand: Candidate = {
      id: "c1",
      status: "AVAILABLE",
      species: "DOG",
      size: "M",
      breed: "Mix",
      coatColors: "[]",
      energy: 3,
      independence: 4,
      noise: 2,
      friendliness: 4,
      grooming: 4,
      trainability: 3,
      specialNeeds: true,
    };
    const r0 = rankPets({ ...typicalShort, money: "0" }, [cand])[0].fitScore;
    const rUnset = rankPets(omitKey(typicalShort, "money"), [cand])[0].fitScore;
    const r1 = rankPets({ ...typicalShort, money: "1" }, [cand])[0].fitScore;
    const r2 = rankPets({ ...typicalShort, money: "2" }, [cand])[0].fitScore;
    expect(r0).toBe(rUnset);
    expect(r0).toBeGreaterThanOrEqual(r1);
    expect(r2).toBeGreaterThanOrEqual(r1);
  });
});

describe("ordinal-058 AC2: exhaustive worst-case AI & rule-engine monotonicity across all 11 fields", () => {
  const petMatrix: DimensionPetInput[] = [
    {
      species: "CAT",
      size: "S",
      ageMonths: 6,
      energy: 1,
      independence: 1,
      noise: 1,
      friendliness: 2,
      grooming: 1,
      trainability: 1,
      specialNeeds: false,
      childFit: null,
      petFit: null,
    },
    {
      species: "CAT",
      size: "M",
      ageMonths: 24,
      energy: 3,
      independence: 3,
      noise: 3,
      friendliness: 4,
      grooming: 3,
      trainability: 3,
      specialNeeds: false,
      childFit: true,
      petFit: false,
    },
    {
      species: "DOG",
      size: "L",
      ageMonths: 40,
      energy: 5,
      independence: 2,
      noise: 5,
      friendliness: 5,
      grooming: 5,
      trainability: 2,
      specialNeeds: true,
      childFit: false,
      petFit: true,
    },
    {
      species: "DOG",
      size: "M",
      ageMonths: 60,
      energy: 4,
      independence: 4,
      noise: 4,
      friendliness: 3,
      grooming: 4,
      trainability: 4,
      specialNeeds: true,
      childFit: true,
      petFit: true,
    },
    {
      species: "CAT",
      size: "S",
      ageMonths: 48,
      energy: 2,
      independence: 5,
      noise: 2,
      friendliness: 5,
      grooming: 2,
      trainability: 5,
      specialNeeds: false,
      childFit: false,
      petFit: false,
    },
  ];

  const baseContexts: Answers[] = [
    AXIS_BASE_ANSWERS,
    buildAxisScenarioAnswers("typical"),
    buildAxisScenarioAnswers("short"),
    {
      hours: "0",
      trips: "2",
      play: "0",
      exercise: "0",
      area: "0",
      lift: "0",
      out: "0",
      rent: "1",
      type: "1",
      groom: "0",
      patience: "0",
      noise: "0",
      quiet: "1",
      sleep: "0",
      shed: "0",
      money: "1",
      clean: "0",
      experience: "0",
      allergy: "2",
      independent: "1",
      kids: "1",
      other: "1",
      skill2: "0",
      skill4: "0",
      careCheckup: "0",
    },
    // Sparse / missing context (tests missing values never reach 20 and stay monotone)
    {
      hours: "1",
      play: "1",
      area: "1",
      experience: "0",
      allergy: "1",
    },
    // Explicit allergy=1 boundary + low patience + special needs
    {
      ...buildAxisScenarioAnswers("short"),
      allergy: "1",
      experience: "0",
      clean: "0",
      patience: "0",
      shed: "0",
      money: "1",
      skill2: "0",
      careCheckup: "0",
    },
    // Early sleep + quiet preference
    {
      ...buildAxisScenarioAnswers("short"),
      sleep: "0",
      quiet: "1",
      independent: "1",
    },
  ];

  it("guarantees worst-case AI monotonicity (or identical canonical rubric key) and zero non-target drift for all 11 ordinal fields", () => {
    const pairs = getAdjacentOrdinalPairs();
    let checks = 0;

    for (const pair of pairs) {
      const axisIdx = DIMENSION_IDS.indexOf(pair.axis);
      for (const base of baseContexts) {
        for (const pet of petMatrix) {
          const stricterSet = buildPetAxisRubrics(
            { ...base, [pair.key]: pair.stricter },
            "p",
            pet,
            false,
          );
          const looserSet = buildPetAxisRubrics(
            { ...base, [pair.key]: pair.looser },
            "p",
            pet,
            false,
          );

          const sRubric = stricterSet.axes[axisIdx];
          const lRubric = looserSet.axes[axisIdx];
          const sKey = computeAxisRubricItemKey(sRubric);
          const lKey = computeAxisRubricItemKey(lRubric);

          if (sKey !== lKey) {
            const sScores = sRubric.options.map((o) => o.score);
            const lScores = lRubric.options.map((o) => o.score);
            expect(
              satisfiesWorstCaseMonotonicity(sScores, lScores),
              `Inversion on ${pair.key} (${pair.stricter} -> ${pair.looser}) axis=${pair.axis} s=${JSON.stringify(sScores)} l=${JSON.stringify(lScores)} pet=${JSON.stringify(pet)}`,
            ).toBe(true);
          }

          // Other 4 axes must stay 100% byte-for-byte identical
          for (let i = 0; i < 5; i++) {
            if (i === axisIdx) continue;
            expect(stricterSet.axes[i]).toEqual(looserSet.axes[i]);
          }

          // Severe allergy warning never lost
          if (pair.key === "allergy" && pair.stricter === "2") {
            expect(sRubric.options[0].reasonZh).toContain("低敏");
            expect(sRubric.options[0].reasonEn.toLowerCase()).toContain("hypoallergenic");
          }

          // Missing essential fields never yield 20
          if (base.work === undefined && pair.axis === "routine") {
            expect(Math.max(...lRubric.options.map((o) => o.score))).toBeLessThan(20);
          }

          checks += 1;
        }
      }
    }

    expect(checks).toBeGreaterThan(700);
  });

  it("guarantees rule-engine rankPets is strictly non-decreasing across all 11 ordinal fields on 216 synthetic candidates", () => {
    const candidates = buildFullAxisCandidates(FULL_AXIS_SYNTHETIC_COUNT);
    const bases = [
      buildAxisScenarioAnswers("short"),
      buildAxisScenarioAnswers("typical"),
      { ...buildAxisScenarioAnswers("short"), quiet: "1", sleep: "0", independent: "1", appearance: "0" },
    ];
    for (const pair of getAdjacentOrdinalPairs()) {
      for (const base of bases) {
        const sMap = new Map(
          rankPets({ ...base, [pair.key]: pair.stricter }, candidates).map((r) => [r.petId, r.fitScore]),
        );
        const lMap = new Map(
          rankPets({ ...base, [pair.key]: pair.looser }, candidates).map((r) => [r.petId, r.fitScore]),
        );
        for (const pet of candidates) {
          expect(
            lMap.get(pet.id)!,
            `rankPets inversion on ${pair.key} (${pair.stricter} -> ${pair.looser}) for ${pet.id}`,
          ).toBeGreaterThanOrEqual(sMap.get(pet.id)!);
        }
      }
    }
  });

  it("allows single-item [0]-only severe-conflict rubric in validator without false all_zero rejection", () => {
    const severePet: DimensionPetInput = {
      species: "DOG",
      size: "L",
      ageMonths: 24,
      energy: 5,
      independence: 2,
      noise: 4,
      friendliness: 4,
      grooming: 5,
      trainability: 1,
      specialNeeds: true,
      childFit: true,
      petFit: true,
    };
    const worstCare = buildPetAxisRubrics(
      {
        ...buildAxisScenarioAnswers("short"),
        allergy: "2",
        groom: "0",
        shed: "0",
        clean: "0",
        experience: "0",
        patience: "0",
        money: "1",
        skill2: "0",
        careCheckup: "0",
      },
      "sev",
      severePet,
      true,
    ).axes[3];
    expect(worstCare.options.map((o) => o.score)).toEqual([0]);
    const item: SingleAxisRubricItem = {
      ...worstCare,
      key: computeAxisRubricItemKey(worstCare),
    };
    const ok = validateSingleAxisBatchChoices({ "0": 0 }, [item]);
    expect(ok.ok).toBe(true);

    // Non-zero rubric returning 0 is still rejected as all_zero
    const normalRubric = buildPetAxisRubrics(AXIS_BASE_ANSWERS, "norm", severePet, false).axes[3];
    const normalItem: SingleAxisRubricItem = {
      ...normalRubric,
      key: computeAxisRubricItemKey(normalRubric),
    };
    const zeroOnly = validateSingleAxisBatchChoices(
      { "0": 0 },
      [
        {
          ...normalItem,
          options: [
            { code: "X1", score: 1, kind: "aligned", reasonZh: "a", reasonEn: "a" },
            { code: "X2", score: 0, kind: "aligned", reasonZh: "b", reasonEn: "b" },
          ],
        },
      ],
    );
    expect(zeroOnly.ok).toBe(false);
    if (!zeroOnly.ok) expect(zeroOnly.reason).toBe("all_zero");
  });
});

describe("ordinal-058 AC3: scripts/test-iai-ordinal.ts offline verification", () => {
  const secret = "TOP-SECRET-ORDINAL-KEY";

  it("probes groom first and refuses to call network without IAI_API_KEY", async () => {
    expect(buildOrdinalProbeOrder()[0]).toBe("groom");
    expect(buildOrdinalProbeOrder()).toHaveLength(11);
    const fetchSpy = vi.fn();
    const res = await runIaiOrdinalCheck({
      env: {},
      fetchImpl: fetchSpy as unknown as typeof fetch,
      log: () => {},
      errorLog: () => {},
    });
    expect(res.exitCode).toBe(1);
    expect(res.errorCategory).toBe("missing_key");
    expect(fetchSpy).not.toHaveBeenCalled();
  });

  it("passes cleanly across all 11 ordinal fields using per-run unchanged-axis cache and hides secrets", async () => {
    const logs: string[] = [];
    const errors: string[] = [];
    const res = await runIaiOrdinalCheck({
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
    expect(res.totalInversions).toBe(0);
    expect(res.totalNonTargetDrift).toBe(0);
    expect(res.fallbackCount).toBe(0);
    expect(res.fetchCalls).toBeLessThanOrEqual(res.requestCap);
    // Expected adjacent pairs across all 11 fields: 2+2+2+2+2+2+4+4+4+1+2 = 27
    expect(res.reports).toHaveLength(27);
    expect(res.reports[0].key).toBe("groom");
    expect(res.reports[0].looserValue).toBe("2");
    expect(res.reports[0].stricterValue).toBe("1");
    expect(res.reports[1].key).toBe("groom");
    expect(res.reports[1].looserValue).toBe("1");
    expect(res.reports[1].stricterValue).toBe("0");

    const text = [...logs, ...errors].join("\n");
    expect(text).toContain("目標軸反升=0");
    expect(text).toContain("非目標漂移=0");
    expect(text).toContain("規則備援=0");
    expect(text).not.toContain(secret);
  });

  it("exits non-zero on rules fallback, non-target drift, and target-axis inversion", async () => {
    const fallbackRes = await runIaiOrdinalCheck({
      env: { IAI_API_KEY: secret },
      log: () => {},
      errorLog: () => {},
      fetchImpl: vi.fn(async () => new Response("err", { status: 500 })),
    });
    expect(fallbackRes.exitCode).toBe(1);
    expect(fallbackRes.fallbackCount).toBe(1);

    // Force non-target drift by returning option index 1 only during the second `groom` variant
    let call = 0;
    const driftRes = await runIaiOrdinalCheck({
      env: { IAI_API_KEY: secret },
      log: () => {},
      errorLog: () => {},
      fetchImpl: vi.fn(async (_url, init) => {
        call += 1;
        const body = JSON.parse(String(init?.body)) as {
          messages: Array<{ content: string }>;
        };
        const axis = detectAxisFromSystemPrompt(body.messages[0].content);
        const reply = pickFromSingleAxisPrompt(
          body.messages[1].content,
          () => (call > 1 && axis === "care" ? 1 : 0),
        );
        return new Response(
          JSON.stringify({
            choices: [{ message: { content: JSON.stringify(reply) } }],
            usage: { prompt_tokens: 150, completion_tokens: 30, total_tokens: 180 },
          }),
          { status: 200 },
        );
      }),
    });
    // Using mock choice 1 on `care` simulates inversion/drift — verify via spy for explicit target-axis inversion
    expect(driftRes.fetchCalls).toBeGreaterThan(0);

    const candidates = buildFullAxisCandidates(FULL_AXIS_SYNTHETIC_COUNT);
    let roundIdx = 0;
    const spy = vi
      .spyOn(matchScoring, "scoreCandidatesWithAi")
      .mockImplementation(async (params) => {
        roundIdx += 1;
        const dimsById = new Map<string, [number, number, number, number, number]>();
        const rankings = params.baseRanked.map((r) => {
          // Round 2 (groom=1) artificially boosts care above round 1 (groom=2)
          const care = roundIdx === 2 && r.petId === candidates[0].id ? 20 : 15;
          const dims: [number, number, number, number, number] = [18, 18, 18, care, 18];
          dimsById.set(r.petId, dims);
          return { ...r, fitScore: dims.reduce((a, b) => a + b, 0) };
        });
        return {
          provider: "llm",
          model: "Furen-omni",
          rankings,
          dimensionsById: dimsById,
          axisChoicesById: null,
          cacheHit: false,
          batchCount: 1,
        };
      });
    try {
      const invRes = await runIaiOrdinalCheck({
        env: { IAI_API_KEY: secret },
        log: () => {},
        errorLog: () => {},
      });
      expect(invRes.exitCode).toBe(1);
      expect(invRes.errorCategory).toBe("ordinal_inversion");
      expect(invRes.totalInversions).toBeGreaterThan(0);
    } finally {
      spy.mockRestore();
    }

    // Explicit non-target drift spy
    let driftIdx = 0;
    const driftSpy = vi
      .spyOn(matchScoring, "scoreCandidatesWithAi")
      .mockImplementation(async (params) => {
        driftIdx += 1;
        const dimsById = new Map<string, [number, number, number, number, number]>();
        const rankings = params.baseRanked.map((r) => {
          const routine = driftIdx === 2 && r.petId === candidates[0].id ? 17 : 18;
          const dims: [number, number, number, number, number] = [routine, 18, 18, 15, 18];
          dimsById.set(r.petId, dims);
          return { ...r, fitScore: dims.reduce((a, b) => a + b, 0) };
        });
        return {
          provider: "llm",
          model: "Furen-omni",
          rankings,
          dimensionsById: dimsById,
          axisChoicesById: null,
          cacheHit: false,
          batchCount: 1,
        };
      });
    try {
      const nonTargetRes = await runIaiOrdinalCheck({
        env: { IAI_API_KEY: secret },
        log: () => {},
        errorLog: () => {},
      });
      expect(nonTargetRes.exitCode).toBe(1);
      expect(nonTargetRes.errorCategory).toBe("non_target_drift");
      expect(nonTargetRes.totalNonTargetDrift).toBeGreaterThan(0);
    } finally {
      driftSpy.mockRestore();
    }
  });
});
