import { afterEach, describe, expect, it, vi } from "vitest";
import type { Answers } from "../../src/features/forms/fields";
import {
  SINGLE_AXIS_SYSTEM_PROMPTS,
  buildPetAxisRubrics,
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
  MAX_COMPARISON_SCORE_DIFF,
  MIN_COMPARISON_FIT_SCORE,
  parseRotationMeta,
  selectMatchBatch,
} from "../../src/lib/matching/rotation";
import {
  SCORE_BATCH_SIZE,
  buildSingleAxisBatchPlan,
  clearMatchScoreCache,
} from "../../src/server/ai/match-scoring";
import * as matchScoring from "../../src/server/ai/match-scoring";
import {
  AXIS_BASE_ANSWERS,
  FULL_AXIS_SYNTHETIC_COUNT,
  buildAxisScenarioAnswers,
  buildFullAxisCandidates,
} from "../../scripts/test-iai-axis";
import {
  buildPlayRoundSpecs,
  runIaiPlayCheck,
} from "../../scripts/test-iai-play";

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

function compactAnswers(input: Record<string, string | undefined>): Answers {
  const out: Answers = {};
  for (const [k, v] of Object.entries(input)) {
    if (v !== undefined) out[k] = v;
  }
  return out;
}

function rangeOf(scores: readonly number[]) {
  return {
    min: Math.min(...scores),
    max: Math.max(...scores),
  };
}

afterEach(() => {
  clearMatchScoreCache();
});

describe("play-057 AC1: strict play-time monotonicity and independent limits", () => {
  const basePet: DimensionPetInput = {
    species: "DOG",
    size: "M",
    ageMonths: 36,
    energy: 3,
    independence: 4,
    noise: 2,
    friendliness: 4,
    grooming: 2,
    trainability: 4,
    specialNeeds: false,
    childFit: true,
    petFit: true,
  };

  it("guarantees max(short) <= min(mid) and max(mid) <= min(long) across broad combinations including missing fields and worst-case AI picks", () => {
    const speciesList = ["CAT", "DOG"] as const;
    const energies = [1, 2, 3, 4, 5] as const;
    const sizes = ["S", "M", "L"] as const;
    const areas = [undefined, "0", "1", "2"] as const;
    const lifts = [undefined, "0", "1"] as const;
    const exercises = [undefined, "0", "1", "2"] as const;
    const rents = [undefined, "0", "1"] as const;
    const outs = [undefined, "0", "1"] as const;
    const types = ["0", "2"] as const;

    let checked = 0;
    for (const species of speciesList) {
      for (const energy of energies) {
        for (const size of sizes) {
          for (const area of areas) {
            for (const lift of lifts) {
              for (const exercise of exercises) {
                for (const rent of rents) {
                  for (const out of outs) {
                    for (const type of types) {
                      const common = compactAnswers({
                        ...AXIS_BASE_ANSWERS,
                        area,
                        lift,
                        exercise,
                        rent,
                        out,
                        type,
                      });
                      const pet: DimensionPetInput = {
                        ...basePet,
                        species,
                        size,
                        energy,
                      };
                      const sSet = buildPetAxisRubrics({ ...common, play: "0" }, "p", pet, false);
                      const mSet = buildPetAxisRubrics({ ...common, play: "1" }, "p", pet, false);
                      const lSet = buildPetAxisRubrics({ ...common, play: "2" }, "p", pet, false);
                      const { play: _dropPlay, ...withoutPlay } = common;
                      void _dropPlay;
                      const uSet = buildPetAxisRubrics(withoutPlay, "p", pet, false);

                      const sScores = sSet.axes[1].options.map((o) => o.score);
                      const mScores = mSet.axes[1].options.map((o) => o.score);
                      const lScores = lSet.axes[1].options.map((o) => o.score);
                      const uScores = uSet.axes[1].options.map((o) => o.score);

                      const sR = rangeOf(sScores);
                      const mR = rangeOf(mScores);
                      const lR = rangeOf(lScores);
                      const uR = rangeOf(uScores);

                      // Strict worst-case AI monotonicity
                      expect(sR.max).toBeLessThanOrEqual(mR.min);
                      expect(mR.max).toBeLessThanOrEqual(lR.min);

                      // Caps required by spec
                      if (energy === 5) expect(sR.max).toBeLessThanOrEqual(9);
                      if (energy === 4) expect(sR.max).toBeLessThanOrEqual(10);

                      // Missing required fields never automatically receive full 20
                      if (area === undefined || exercise === undefined || rent === undefined) {
                        expect(lR.max).toBeLessThan(20);
                      }
                      expect(uR.max).toBeLessThan(20);

                      // Low energy difference across tiers stays small (1 pt per step)
                      if (energy <= 2) {
                        expect(mR.max - sR.max).toBe(1);
                        expect(lR.max - mR.max).toBe(1);
                      }

                      // Each option list has >= 2 distinct valid scores in 0..20 with distinct reasons
                      for (const rubric of [sSet.axes[1], mSet.axes[1], lSet.axes[1]]) {
                        expect(rubric.options.length).toBeGreaterThanOrEqual(2);
                        expect(new Set(rubric.options.map((o) => o.score)).size).toBe(rubric.options.length);
                        for (const opt of rubric.options) {
                          expect(opt.score).toBeGreaterThanOrEqual(0);
                          expect(opt.score).toBeLessThanOrEqual(20);
                          expect(opt.reasonZh.trim().length).toBeGreaterThan(0);
                          expect(opt.reasonEn.trim().length).toBeGreaterThan(0);
                        }
                      }

                      // Other 4 axes are strictly unaffected by `play`
                      for (const axIdx of [0, 2, 3, 4] as const) {
                        expect(sSet.axes[axIdx]).toEqual(mSet.axes[axIdx]);
                        expect(mSet.axes[axIdx]).toEqual(lSet.axes[axIdx]);
                      }

                      checked += 1;
                    }
                  }
                }
              }
            }
          }
        }
      }
    }
    expect(checked).toBeGreaterThan(10_000);
  }, 45_000);

  it("stacks independent space, elevator, rent, and missing-field penalties without letting short play erase them", () => {
    const shortBase = { ...AXIS_BASE_ANSWERS, play: "0" };
    const smallSPet: DimensionPetInput = { ...basePet, species: "DOG", size: "S", energy: 5 };
    const largeLPet: DimensionPetInput = { ...basePet, species: "DOG", size: "L", energy: 5 };

    const roomyShort = buildPetAxisRubrics(
      { ...shortBase, area: "2", lift: "1", rent: "0", type: "1" },
      "r",
      smallSPet,
      false,
    ).axes[1].options.map((o) => o.score);
    const compactLargeShort = buildPetAxisRubrics(
      { ...shortBase, area: "0", lift: "1", rent: "0", type: "1" },
      "c",
      largeLPet,
      false,
    ).axes[1].options.map((o) => o.score);
    const noLiftCompactLargeShort = buildPetAxisRubrics(
      { ...shortBase, area: "0", lift: "0", rent: "0", type: "1" },
      "nl",
      largeLPet,
      false,
    ).axes[1].options.map((o) => o.score);
    const missingAreaShort = buildPetAxisRubrics(
      compactAnswers({ ...shortBase, area: undefined, lift: "1", rent: "0", type: "1" }),
      "ma",
      smallSPet,
      false,
    ).axes[1].options.map((o) => o.score);

    expect(Math.max(...compactLargeShort)).toBeLessThan(Math.max(...roomyShort));
    expect(Math.max(...noLiftCompactLargeShort)).toBeLessThan(Math.max(...compactLargeShort));
    expect(Math.max(...missingAreaShort)).toBeLessThan(Math.max(...roomyShort));
  });

  it("handles extreme low boundary (penalty=9 on energy=5, play=0) with distinct [1,0] and preserved monotonicity", () => {
    const largeHighDog: DimensionPetInput = {
      ...basePet,
      species: "DOG",
      size: "L",
      energy: 5,
    };
    const worstBase = {
      ...AXIS_BASE_ANSWERS,
      area: "0",
      lift: "0",
      exercise: "1",
      out: "0",
      rent: "1",
      type: "1",
    };
    const shortScores = buildPetAxisRubrics(
      { ...worstBase, play: "0" },
      "w-s",
      largeHighDog,
      false,
    ).axes[1].options.map((o) => o.score);
    const midScores = buildPetAxisRubrics(
      { ...worstBase, play: "1" },
      "w-m",
      largeHighDog,
      false,
    ).axes[1].options.map((o) => o.score);
    expect(shortScores).toEqual([1, 0]);
    expect(Math.max(...shortScores)).toBeLessThanOrEqual(Math.min(...midScores));
  });

  it("keeps rule-engine rankPets strictly non-decreasing as play time grows across all trait combinations", () => {
    const sizes = ["S", "M", "L"] as const;
    const speciesList = ["CAT", "DOG"] as const;
    for (const species of speciesList) {
      for (const size of sizes) {
        for (const energy of [1, 2, 3, 4, 5]) {
          for (const area of ["0", "1", "2"]) {
            for (const exercise of ["0", "1", "2"]) {
              for (const out of ["0", "1"]) {
                const pet: Candidate = {
                  id: "mono-pet",
                  status: "AVAILABLE",
                  species,
                  size,
                  breed: "Mix",
                  coatColors: "[]",
                  energy,
                  independence: 4,
                  noise: 2,
                  friendliness: 4,
                  grooming: 2,
                  trainability: 4,
                  specialNeeds: false,
                };
                const base = {
                  ...AXIS_BASE_ANSWERS,
                  area,
                  exercise,
                  out,
                  appearance: "0",
                };
                const s = rankPets({ ...base, play: "0" }, [pet])[0].fitScore;
                const m = rankPets({ ...base, play: "1" }, [pet])[0].fitScore;
                const l = rankPets({ ...base, play: "2" }, [pet])[0].fitScore;
                expect(m).toBeGreaterThanOrEqual(s);
                expect(l).toBeGreaterThanOrEqual(m);
              }
            }
          }
        }
      }
    }
  });
});

describe("play-057 AC2: real-condition stratification, diverse tie-breaking, and batch safety", () => {
  it("sharply reduces all-20 concentration and expands unique totals on the 216 synthetic pool without exploding batch counts", () => {
    const candidates = buildFullAxisCandidates(FULL_AXIS_SYNTHETIC_COUNT);
    const scoreInputs = candidates.map((p) => ({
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

    const simulateScenario = (answers: typeof AXIS_BASE_ANSWERS) => {
      const plan = buildSingleAxisBatchPlan({
        answers,
        petIds: candidates.map((c) => c.id),
        candidates: scoreInputs,
        batchSize: SCORE_BATCH_SIZE,
      });
      // Keep single-axis batch counts compact enough for the 40s production timeout budget
      expect(plan.totalBatches).toBeLessThanOrEqual(30);

      // Verify validation accepts primary rubric scores without false uniform_batch_copy errors
      for (const batch of plan.batches) {
        const payload: Record<string, number> = {};
        batch.items.forEach((it, idx) => {
          payload[String(idx)] = it.options[0].score;
        });
        const valid = validateSingleAxisBatchChoices(
          payload,
          batch.items as readonly SingleAxisRubricItem[],
        );
        expect(valid.ok).toBe(true);
      }

      const totals: number[] = [];
      const dimCombos: string[] = [];
      let all20Count = 0;
      const baseRanked = rankPets(answers, candidates, {}, "zh-TW");
      const hardMap = new Map(baseRanked.map((r) => [r.petId, r.hard]));

      for (const pet of candidates) {
        const rubrics = buildPetAxisRubrics(
          answers,
          pet.id,
          pet,
          hardMap.get(pet.id) === true,
        );
        const dims = rubrics.axes.map((a) => a.options[0].score);
        if (dims.every((d) => d === 20)) all20Count += 1;
        const sum = dims.reduce((a, b) => a + b, 0);
        totals.push(hardMap.get(pet.id) ? Math.min(45, sum) : sum);
        dimCombos.push(dims.join(","));
      }
      return {
        all20Count,
        uniqueTotals: new Set(totals).size,
        uniqueDimCombos: new Set(dimCombos).size,
        maxTotal: Math.max(...totals),
        totalBatches: plan.totalBatches,
      };
    };

    const baseStats = simulateScenario(buildAxisScenarioAnswers("base"));
    const typicalLong = simulateScenario(buildAxisScenarioAnswers("typical"));
    const typicalMid = simulateScenario({
      ...buildAxisScenarioAnswers("typical"),
      play: "1",
    });
    const typicalShort = simulateScenario(buildAxisScenarioAnswers("short"));

    // Eliminates all-20 flood (was 85/216) and expands distinct totals over prior baseline (base: 4 unique)
    expect(baseStats.all20Count).toBe(0);
    expect(baseStats.uniqueTotals).toBeGreaterThanOrEqual(7);
    expect(baseStats.totalBatches).toBeLessThanOrEqual(20);
    expect(typicalLong.all20Count).toBe(0);
    expect(typicalLong.uniqueTotals).toBeGreaterThanOrEqual(12);
    expect(typicalMid.all20Count).toBe(0);
    expect(typicalMid.uniqueTotals).toBeGreaterThanOrEqual(15);
    expect(typicalShort.all20Count).toBe(0);
    expect(typicalShort.uniqueTotals).toBeGreaterThanOrEqual(18);
  });

  it("does not fabricate missing skills as refusals or penalize childFit=false when kids=0", () => {
    const typical = buildAxisScenarioAnswers("typical");
    const specialPet: DimensionPetInput = {
      species: "CAT",
      size: "S",
      ageMonths: 40,
      energy: 2,
      independence: 4,
      noise: 1,
      friendliness: 4,
      grooming: 1,
      trainability: 4,
      specialNeeds: true,
      childFit: false,
      petFit: false,
    };
    const rubrics = buildPetAxisRubrics(typical, "sp", specialPet, false);
    // Care axis: missing skill2/careCheckup stays needs_confirm, not known refusal
    expect(rubrics.axes[3].options[0].kind).toBe("needs_confirm");
    expect(rubrics.axes[3].options[0].reasonZh).toContain("未填寫");
    // Household axis: kids=0, other=0 never treats childFit=false as conflict
    expect(rubrics.axes[4].options[0].kind).toBe("aligned");
    expect(rubrics.axes[4].options[0].reasonZh).toContain("不構成衝突");

    // Same pet with kids=0, other=0, shy (friendliness=2) and missing skill5 stays needs_confirm
    const shyRubric = buildPetAxisRubrics(
      typical,
      "shy",
      { ...specialPet, friendliness: 2 },
      false,
    ).axes[4];
    expect(shyRubric.options[0].kind).toBe("needs_confirm");
    expect(shyRubric.options[0].reasonZh).toContain("未填寫");

    // Legitimate uniform scores within aligned adjacent tiers (spread=2) no longer trigger false uniform_batch_copy
    const adjacentAligned: SingleAxisRubricItem[] = [0, 1, 2, 3].map((idx) => ({
      axis: "activity",
      evidenceZh: `e${idx}`,
      evidenceEn: `e${idx}`,
      signature: `A:adj:${idx}`,
      key: `k-adj-${idx}`,
      options: [
        {
          code: "AF1",
          score: idx === 0 ? 20 : idx === 1 ? 19 : 18,
          kind: "aligned",
          reasonZh: "r1",
          reasonEn: "r1",
        },
        {
          code: "AF2",
          score: idx === 0 ? 18 : idx === 1 ? 18 : 17,
          kind: "aligned",
          reasonZh: "r2",
          reasonEn: "r2",
        },
      ],
    }));
    expect(
      validateSingleAxisBatchChoices(
        { "0": 18, "1": 18, "2": 18, "3": 18 },
        adjacentAligned,
      ).ok,
    ).toBe(true);
  });

  it("prioritizes distinct 5-dimension profiles among tied fitScores without lowering rank or breaking rotation", () => {
    const mk = (id: string, fitScore: number, sig: string, hard = false) => ({
      petId: id,
      fitScore,
      hard,
      reasons: [],
      cautions: [],
      firstWeekTips: [],
      dimensionSignature: sig,
    });

    const pool = [
      mk("P1", 98, "20,20,20,20,18"),
      mk("P2", 95, "19,19,19,19,19"),
      mk("P3", 95, "19,19,19,19,19"),
      mk("P4", 95, "19,19,19,19,19"),
      mk("P5", 95, "20,18,19,19,19"),
      mk("P6", 95, "18,20,20,18,19"),
      mk("P7", 95, "19,20,18,20,18"),
      mk("P8", 94, "20,19,18,18,19"),
    ];

    const first = selectMatchBatch(pool, { limit: 5 });
    // Strictly preserves P1 (98) and picks 4 distinct 95-score dimension profiles instead of P2..P5
    expect(first.selected.map((p) => p.petId)).toEqual([
      "P1",
      "P2",
      "P5",
      "P6",
      "P7",
    ]);
    expect(first.selected.map((p) => p.fitScore)).toEqual([98, 95, 95, 95, 95]);

    // Rerun rotates unseen suitable items (P3, P4, P8) cleanly
    const second = selectMatchBatch(pool, {
      limit: 5,
      isRerun: true,
      seenIds: first.rotation.seenIds,
      previousCycleCount: first.rotation.cycleCount,
      previousShownIds: first.rotation.lastShownIds,
    });
    const secondIds = second.selected.map((p) => p.petId);
    expect(secondIds).toContain("P3");
    expect(secondIds).toContain("P4");
    expect(secondIds).toContain("P8");

    // Identical profiles can legitimately tie and fill all slots in petId order
    const allSame = [
      mk("A1", 92, "18,18,19,19,18"),
      mk("A2", 92, "18,18,19,19,18"),
      mk("A3", 92, "18,18,19,19,18"),
      mk("A4", 92, "18,18,19,19,18"),
      mk("A5", 92, "18,18,19,19,18"),
      mk("A6", 92, "18,18,19,19,18"),
    ];
    expect(selectMatchBatch(allSame, { limit: 5 }).selected.map((p) => p.petId)).toEqual([
      "A1",
      "A2",
      "A3",
      "A4",
      "A5",
    ]);
  });
});

describe("play-057 AC3: scripts/test-iai-play.ts offline verification", () => {
  const secret = "TOP-SECRET-PLAY-KEY";

  it("refuses to call network without IAI_API_KEY", async () => {
    const fetchSpy = vi.fn();
    const res = await runIaiPlayCheck({
      env: {},
      fetchImpl: fetchSpy as unknown as typeof fetch,
      log: () => {},
      errorLog: () => {},
    });
    expect(res.exitCode).toBe(1);
    expect(res.errorCategory).toBe("missing_key");
    expect(fetchSpy).not.toHaveBeenCalled();
  });

  it("passes all 4 rounds cleanly with zero activity inversions, zero other-axis drift, and hides secrets", async () => {
    expect(buildPlayRoundSpecs().map((s) => s.id)).toEqual([
      "base",
      "typical-long",
      "typical-mid",
      "typical-short",
    ]);
    const logs: string[] = [];
    const errors: string[] = [];
    const res = await runIaiPlayCheck({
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
            usage: { prompt_tokens: 300, completion_tokens: 60, total_tokens: 360 },
          }),
          { status: 200 },
        );
      }),
    });
    expect(res.exitCode).toBe(0);
    expect(res.rounds).toHaveLength(4);
    expect(res.comparisons).toHaveLength(3);
    expect(res.fetchCalls).toBeLessThanOrEqual(res.requestCap);
    for (const cmp of res.comparisons) {
      expect(cmp.comparedCount).toBe(FULL_AXIS_SYNTHETIC_COUNT);
      expect(cmp.activityInversionCount).toBe(0);
      expect(cmp.otherAxisDriftCount).toBe(0);
    }
    const text = [...logs, ...errors].join("\n");
    expect(text).toContain("同 ID 216 隻三段比較");
    expect(text).toContain("原始前5摘要：");
    expect(text).toContain("推薦前5摘要：");
    expect(text).toContain("diversityComparisonCount=");
    expect(text).toContain("活動反升=0");
    expect(text).toContain("其他四項漂移=0");
    expect(text).not.toContain(secret);
  });

  it("exits non-zero on non-target drift and on rules fallback", async () => {
    // Non-target drift: shift `noise` answers to option index 1 during the last round
    const candidates = buildFullAxisCandidates(FULL_AXIS_SYNTHETIC_COUNT);
    const specs = buildPlayRoundSpecs();
    const first3Batches = specs.slice(0, 3).reduce(
      (sum, spec) =>
        sum +
        buildSingleAxisBatchPlan({
          answers: spec.answers,
          petIds: candidates.map((c) => c.id),
          candidates: candidates.map((p) => ({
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
          })),
          batchSize: SCORE_BATCH_SIZE,
        }).totalBatches,
      0,
    );

    let callIdx = 0;
    const driftRes = await runIaiPlayCheck({
      env: { IAI_API_KEY: secret },
      log: () => {},
      errorLog: () => {},
      fetchImpl: vi.fn(async (_url, init) => {
        callIdx += 1;
        const body = JSON.parse(String(init?.body)) as {
          messages: Array<{ content: string }>;
        };
        const axis = detectAxisFromSystemPrompt(body.messages[0].content);
        const reply = pickFromSingleAxisPrompt(
          body.messages[1].content,
          () => (callIdx > first3Batches && axis === "noise" ? 1 : 0),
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

    // Fallback on HTTP 500
    const fallbackRes = await runIaiPlayCheck({
      env: { IAI_API_KEY: secret },
      log: () => {},
      errorLog: () => {},
      fetchImpl: vi.fn(async () => new Response("err", { status: 500 })),
    });
    expect(fallbackRes.exitCode).toBe(1);
    expect(fallbackRes.rounds[0].provider).toBe("rules");
  });

  it("exits non-zero with activity_inversion when a short-play round raises an activity score", async () => {
    const candidates = buildFullAxisCandidates(FULL_AXIS_SYNTHETIC_COUNT);
    let roundIdx = 0;
    const spy = vi
      .spyOn(matchScoring, "scoreCandidatesWithAi")
      .mockImplementation(async (params) => {
        roundIdx += 1;
        const dimsById = new Map<string, [number, number, number, number, number]>();
        const rankings = params.baseRanked.map((r) => {
          // Force round 4 (typical-short) to invert activity score for the first candidate
          const act = roundIdx === 4 && r.petId === candidates[0].id ? 20 : 15;
          const dims: [number, number, number, number, number] = [18, act, 18, 18, 18];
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
      const res = await runIaiPlayCheck({
        env: { IAI_API_KEY: secret },
        log: () => {},
        errorLog: () => {},
      });
      expect(res.exitCode).toBe(1);
      expect(res.errorCategory).toBe("activity_inversion");
      expect(res.comparisons.some((c) => c.activityInversionCount > 0)).toBe(true);
    } finally {
      spy.mockRestore();
    }
  });
});

describe("play-057 r2 AC2/AC3: diversity comparison selection, safety bounds, and rotation integrity", () => {
  const mk = (
    id: string,
    fitScore: number,
    sig?: string,
    hard = false,
  ) => ({
    petId: id,
    fitScore,
    hard,
    reasons: [],
    cautions: [],
    firstWeekTips: [],
    ...(sig !== undefined ? { dimensionSignature: sig } : {}),
  });

  it("replaces up to 2 duplicate seats when all 5 tie with identical signatures, preferring distinct total scores within 3 pts", () => {
    expect(MAX_COMPARISON_SCORE_DIFF).toBe(3);
    expect(MIN_COMPARISON_FIT_SCORE).toBe(70);

    const pool = [
      mk("P1", 95, "19,19,19,19,19"),
      mk("P2", 95, "19,19,19,19,19"),
      mk("P3", 95, "19,19,19,19,19"),
      mk("P4", 95, "19,19,19,19,19"),
      mk("P5", 95, "19,19,19,19,19"),
      mk("P6", 94, "20,19,19,18,18"),
      mk("P7", 94, "19,20,18,19,18"),
      mk("P8", 93, "20,18,19,18,18"),
      mk("P9", 91, "18,18,19,18,18"),
    ];
    const res = selectMatchBatch(pool, { limit: 5 });
    // Keeps original top 3 (P1, P2, P3); swaps P4/P5 with P6 (94) and P8 (93) for distinct totals & signatures
    expect(res.selected.map((p) => p.petId)).toEqual([
      "P1",
      "P2",
      "P3",
      "P6",
      "P8",
    ]);
    expect(res.selected.map((p) => p.fitScore)).toEqual([95, 95, 95, 94, 93]);
    expect(res.rotation.diversityComparisonCount).toBe(2);
    expect(res.rotation.comparisonAdded).toBe(false);
    expect(res.rotation.comparisonPetId).toBeUndefined();
    // Original input scores remain untouched
    expect(pool.find((p) => p.petId === "P6")!.fitScore).toBe(94);
    expect(pool.find((p) => p.petId === "P8")!.fitScore).toBe(93);
  });

  it("handles 4-way ties cleanly (both [98,95x4] and [95x4,92]) and preserves originally distinct dimension profiles", () => {
    const withHigherTop1 = [
      mk("T1", 98, "20,20,20,19,19"),
      mk("A1", 95, "19,19,19,19,19"),
      mk("A2", 95, "19,19,19,19,19"),
      mk("A3", 95, "19,19,19,19,19"),
      mk("A4", 95, "19,19,19,19,19"),
      mk("C1", 94, "20,18,19,19,18"),
      mk("C2", 92, "19,18,18,19,18"),
    ];
    const r1 = selectMatchBatch(withHigherTop1, { limit: 5 });
    expect(r1.selected.map((p) => p.petId)).toEqual([
      "T1",
      "A1",
      "A2",
      "C1",
      "C2",
    ]);
    expect(r1.rotation.diversityComparisonCount).toBe(2);

    // When rank 5 already has a distinct score (93), only 1 duplicate seat (rank 4) is swapped for 92 (diff 3 <= 3)
    const withDistinct5 = [
      mk("A1", 95, "19,19,19,19,19"),
      mk("A2", 95, "19,19,19,19,19"),
      mk("A3", 95, "19,19,19,19,19"),
      mk("A4", 95, "19,19,19,19,19"),
      mk("B1", 93, "18,19,19,19,18"),
      mk("C1", 92, "18,18,19,19,18"),
    ];
    const r2 = selectMatchBatch(withDistinct5, { limit: 5 });
    expect(r2.selected.map((p) => p.petId)).toEqual([
      "A1",
      "A2",
      "A3",
      "B1",
      "C1",
    ]);
    expect(r2.rotation.diversityComparisonCount).toBe(1);

    // When one of the tied seats already has a distinct dimension signature, preserve it and swap only 1 seat
    const withDistinctSig = [
      mk("A1", 95, "19,19,19,19,19"),
      mk("A2", 95, "19,19,19,19,19"),
      mk("A3", 95, "19,19,19,19,19"),
      mk("A4", 95, "19,19,19,19,19"),
      mk("D1", 95, "20,18,19,19,19"),
      mk("C1", 94, "20,18,19,19,18"),
      mk("C2", 93, "19,18,18,19,18"),
    ];
    const r3 = selectMatchBatch(withDistinctSig, { limit: 5 });
    expect(r3.selected.map((p) => p.petId)).toContain("D1");
    expect(r3.selected.map((p) => p.petId)).toEqual([
      "A1",
      "A2",
      "A3",
      "D1",
      "C1",
    ]);
    expect(r3.rotation.diversityComparisonCount).toBe(1);
  });

  it("refuses swaps for true ties with no valid nearby candidates, >3 pt gaps, below safety threshold 70, non-AI, and hard conflicts", () => {
    // True tie with no distinct-score alternative
    const trueTie = Array.from({ length: 6 }, (_, i) =>
      mk(`T${i + 1}`, 95, "19,19,19,19,19"),
    );
    const tRes = selectMatchBatch(trueTie, { limit: 5 });
    expect(tRes.selected.map((p) => p.petId)).toEqual(["T1", "T2", "T3", "T4", "T5"]);
    expect(tRes.rotation.diversityComparisonCount).toBeUndefined();

    // Gap of 4 (> 3) must NOT be pulled in
    const tooFar = [
      ...Array.from({ length: 5 }, (_, i) => mk(`A${i + 1}`, 95, "19,19,19,19,19")),
      mk("F1", 91, "18,18,19,18,18"),
    ];
    expect(selectMatchBatch(tooFar, { limit: 5 }).rotation.diversityComparisonCount).toBeUndefined();

    // Partial: 1 within 3 pts (94) and 1 too far (91) => swaps exactly 1 seat
    const partial = [
      ...Array.from({ length: 5 }, (_, i) => mk(`A${i + 1}`, 95, "19,19,19,19,19")),
      mk("OK1", 94, "20,19,18,19,18"),
      mk("FAR1", 91, "18,18,19,18,18"),
    ];
    const pRes = selectMatchBatch(partial, { limit: 5 });
    expect(pRes.rotation.diversityComparisonCount).toBe(1);
    expect(pRes.selected.map((p) => p.petId)).toEqual(["A1", "A2", "A3", "A4", "OK1"]);

    // Suitability safety threshold: 69 < 70 rejected, 70 >= 70 accepted
    const belowThreshold = [
      ...Array.from({ length: 5 }, (_, i) => mk(`L${i + 1}`, 72, "14,14,15,14,15")),
      mk("LOW69", 69, "14,14,14,13,14"),
    ];
    expect(selectMatchBatch(belowThreshold, { limit: 5 }).rotation.diversityComparisonCount).toBeUndefined();

    const atThreshold = [
      ...Array.from({ length: 5 }, (_, i) => mk(`L${i + 1}`, 72, "14,14,15,14,15")),
      mk("OK70", 70, "14,14,14,14,14"),
    ];
    const atRes = selectMatchBatch(atThreshold, { limit: 5 });
    expect(atRes.rotation.diversityComparisonCount).toBe(1);
    expect(atRes.selected.map((p) => p.petId)).toContain("OK70");

    // Non-AI (no dimensionSignature) never swaps
    const nonAi = [
      ...Array.from({ length: 5 }, (_, i) => mk(`N${i + 1}`, 95)),
      mk("N6", 94),
    ];
    const nRes = selectMatchBatch(nonAi, { limit: 5 });
    expect(nRes.selected.map((p) => p.petId)).toEqual(["N1", "N2", "N3", "N4", "N5"]);
    expect(nRes.rotation.diversityComparisonCount).toBeUndefined();

    // Hard conflicts are never selected as comparison items
    const withHard = [
      ...Array.from({ length: 5 }, (_, i) => mk(`S${i + 1}`, 95, "19,19,19,19,19")),
      mk("H1", 94, "20,18,19,19,18", true),
      mk("H2", 45, "18,18,18,18,18", true),
    ];
    const hRes = selectMatchBatch(withHard, { limit: 5 });
    expect(hRes.selected.map((p) => p.petId)).toEqual(["S1", "S2", "S3", "S4", "S5"]);
    expect(hRes.rotation.diversityComparisonCount).toBeUndefined();
  });

  it("never overrides rotation unseen priority or previous-page exclusion", () => {
    // unseen >= 5: must NOT pull a seen candidate for comparison
    const unseenPool = [
      ...Array.from({ length: 6 }, (_, i) => mk(`U${i + 1}`, 95, "19,19,19,19,19")),
      mk("SEEN94", 94, "20,18,19,19,18"),
    ];
    const rerunUnseen = selectMatchBatch(unseenPool, {
      limit: 5,
      isRerun: true,
      seenIds: ["SEEN94"],
      previousShownIds: ["SEEN94"],
    });
    expect(rerunUnseen.selected.map((p) => p.petId)).not.toContain("SEEN94");
    expect(rerunUnseen.rotation.diversityComparisonCount).toBeUndefined();

    // partial unseen (2 unseen, 3 non-previous seen filling slots, 1 non-previous 94 alt, 1 previous 93):
    // keeps both unseen items and swaps a duplicate non-previous seen seat with ALT94 (never PREV93)
    const partialPool = [
      mk("A1_U", 95, "19,19,19,19,19"),
      mk("A2_U", 95, "19,19,19,19,19"),
      mk("S1", 95, "19,19,19,19,19"),
      mk("S2", 95, "19,19,19,19,19"),
      mk("S3", 95, "19,19,19,19,19"),
      mk("PREV93", 93, "19,18,18,19,19"),
      mk("ALT94", 94, "20,18,19,19,18"),
    ];
    const rerunPartial = selectMatchBatch(partialPool, {
      limit: 5,
      isRerun: true,
      seenIds: ["S1", "S2", "S3", "PREV93", "ALT94"],
      previousShownIds: ["PREV93"],
    });
    const partialIds = rerunPartial.selected.map((p) => p.petId);
    expect(partialIds).toContain("A1_U");
    expect(partialIds).toContain("A2_U");
    expect(partialIds).toContain("ALT94");
    expect(partialIds).not.toContain("PREV93");
    expect(rerunPartial.rotation.diversityComparisonCount).toBe(1);

    // full cycle (0 unseen): must NOT pull comparison item from previousShownIds
    const cyclePool = [
      ...Array.from({ length: 5 }, (_, i) => mk(`N${i + 1}`, 95, "19,19,19,19,19")),
      mk("PREV94", 94, "20,18,19,19,18"),
    ];
    const rerunCycle = selectMatchBatch(cyclePool, {
      limit: 5,
      isRerun: true,
      seenIds: cyclePool.map((p) => p.petId),
      previousShownIds: ["PREV94"],
    });
    expect(rerunCycle.selected.map((p) => p.petId)).not.toContain("PREV94");
    expect(rerunCycle.rotation.diversityComparisonCount).toBeUndefined();
  });

  it("parses diversityComparisonCount strictly and preserves legacy comparisonAdded records", () => {
    const valid = JSON.stringify({
      rankings: [{ petId: "A" }],
      rotation: {
        seenIds: ["A"],
        lastShownIds: ["A"],
        eligibleCount: 10,
        suitableCount: 10,
        cycleCount: 0,
        cycled: false,
        noAlternatives: false,
        comparisonAdded: false,
        diversityComparisonCount: 2,
      },
    });
    expect(parseRotationMeta(valid)?.diversityComparisonCount).toBe(2);

    const legacyComparison = JSON.stringify({
      rankings: [{ petId: "A" }],
      rotation: {
        seenIds: ["A"],
        lastShownIds: ["A"],
        eligibleCount: 10,
        suitableCount: 10,
        cycleCount: 0,
        cycled: false,
        noAlternatives: false,
        comparisonAdded: true,
        comparisonPetId: "B",
      },
    });
    const parsedLegacy = parseRotationMeta(legacyComparison)!;
    expect(parsedLegacy.comparisonAdded).toBe(true);
    expect(parsedLegacy.comparisonPetId).toBe("B");
    expect(parsedLegacy.diversityComparisonCount).toBeUndefined();

    for (const bad of [-1, 3, 1.5, "2", true, null]) {
      const corrupt = JSON.stringify({
        rankings: [{ petId: "A" }],
        rotation: {
          seenIds: ["A"],
          lastShownIds: ["A"],
          eligibleCount: 10,
          suitableCount: 10,
          cycleCount: 0,
          cycled: false,
          noAlternatives: false,
          comparisonAdded: false,
          diversityComparisonCount: bad,
        },
      });
      expect(parseRotationMeta(corrupt)?.diversityComparisonCount).toBeUndefined();
    }
  });
});
