import path from "node:path";
import { fileURLToPath } from "node:url";
import type { Answers } from "../src/features/forms/fields";
import { DIMENSION_IDS, type DimensionId } from "../src/lib/matching/dimensions";
import { rankPets, type Candidate } from "../src/lib/matching/engine";
import { selectMatchBatch } from "../src/lib/matching/rotation";
import {
  IAI_MODEL,
  IaiProviderError,
  type IaiCallMeta,
  type IaiErrorCategory,
} from "../src/server/ai/iai";
import {
  PRODUCTION_SCORE_OPTIONS,
  SCORE_BATCH_SIZE,
  buildSingleAxisBatchPlan,
  createIaiScoreProvider,
  scoreCandidatesWithAi,
  type AiScoringResult,
  type ScoreCandidateInput,
} from "../src/server/ai/match-scoring";

const SAFE_ERROR_CATEGORIES = new Set<string>([
  "missing_key",
  "missing_flag",
  "invalid_scenario_flags",
  "timeout",
  "network",
  "redirect",
  "http_auth",
  "http_quota",
  "http_server",
  "http_client",
  "invalid_response",
  "invalid_json",
  "invalid_shape",
  "invalid_index",
  "invalid_score",
  "all_zero",
  "uniform_batch_copy",
  "invalid_scores",
  "incomplete_scores",
  "missing_candidate_profile",
  "provider_error",
  "fallback_to_rules",
  "missing_dimensions",
  "missing_axis_choices",
  "baseline_missing_axis_choices",
  "target_axis_did_not_drop",
  "target_axis_above_limit",
  "total_score_above_limit",
  "non_target_drift",
  "over_budget",
]);

function safeErrorCategory(raw?: string): string {
  if (raw && SAFE_ERROR_CATEGORIES.has(raw)) return raw;
  return "unknown_error";
}

function summarizeSafeErrors(errors: readonly IaiErrorCategory[]): string {
  if (errors.length === 0) return "無";
  const counts = new Map<string, number>();
  for (const err of errors) {
    const code = safeErrorCategory(err);
    counts.set(code, (counts.get(code) ?? 0) + 1);
  }
  return [...counts.entries()].map(([k, v]) => `${k}(${v})`).join(", ");
}

export const FULL_AXIS_SYNTHETIC_COUNT = 216;
export const CLIENT_TOTAL_BUDGET_MS = 105_000;

export interface AxisSyntheticCandidate extends Candidate {
  ageMonths: number;
  childFit: boolean | null;
  petFit: boolean | null;
}

export const AXIS_BASE_ANSWERS: Answers = {
  hours: "2",
  work: "0",
  trips: "0",
  sleep: "1",
  exercise: "2",
  play: "2",
  out: "1",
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
  careCheckup: "1",
  skill1: "1",
  skill2: "1",
  skill4: "1",
  skill5: "1",
  independent: "0",
  quiet: "0",
  kids: "0",
  other: "0",
  allergy: "0",
  appearance: "0",
};

export type AxisFullScenario = "base" | "typical" | "short";

export function buildAxisScenarioAnswers(
  scenario: AxisFullScenario,
): Answers {
  if (scenario === "base") {
    return { ...AXIS_BASE_ANSWERS };
  }
  const next: Answers = { ...AXIS_BASE_ANSWERS };
  delete next.careCheckup;
  delete next.skill1;
  delete next.skill2;
  delete next.skill4;
  delete next.skill5;
  return {
    ...next,
    trips: "1",
    sleep: "0",
    exercise: "1",
    play: scenario === "short" ? "0" : "2",
    area: "1",
    type: "1",
    yard: "0",
    groom: "1",
    patience: "2",
    noise: "2",
    shed: "3",
  };
}

export const AXIS_FIXED_CANDIDATES: AxisSyntheticCandidate[] = [
  {
    id: "syn-axis-01",
    status: "AVAILABLE",
    species: "CAT",
    size: "S",
    breed: "合成虎斑貓",
    coatColors: '["橘色"]',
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
  },
  {
    id: "syn-axis-02",
    status: "AVAILABLE",
    species: "CAT",
    size: "S",
    breed: "合成三花貓",
    coatColors: '["白色"]',
    ageMonths: 36,
    energy: 2,
    independence: 1,
    noise: 1,
    friendliness: 4,
    grooming: 2,
    trainability: 4,
    specialNeeds: false,
    childFit: true,
    petFit: true,
  },
  {
    id: "syn-axis-03",
    status: "AVAILABLE",
    species: "DOG",
    size: "M",
    breed: "合成米克斯犬",
    coatColors: '["黑色"]',
    ageMonths: 40,
    energy: 3,
    independence: 4,
    noise: 5,
    friendliness: 4,
    grooming: 2,
    trainability: 4,
    specialNeeds: false,
    childFit: true,
    petFit: true,
  },
  {
    id: "syn-axis-04",
    status: "AVAILABLE",
    species: "CAT",
    size: "M",
    breed: "合成長毛貓",
    coatColors: '["灰色"]',
    ageMonths: 48,
    energy: 2,
    independence: 4,
    noise: 1,
    friendliness: 4,
    grooming: 5,
    trainability: 4,
    specialNeeds: false,
    childFit: true,
    petFit: true,
  },
  {
    id: "syn-axis-05",
    status: "AVAILABLE",
    species: "DOG",
    size: "M",
    breed: "合成成犬",
    coatColors: '["黃色"]',
    ageMonths: 32,
    energy: 3,
    independence: 4,
    noise: 2,
    friendliness: 3,
    grooming: 2,
    trainability: 3,
    specialNeeds: false,
    childFit: false,
    petFit: true,
  },
  {
    id: "syn-axis-06",
    status: "AVAILABLE",
    species: "CAT",
    size: "S",
    breed: "合成未知控制貓",
    coatColors: '["橘色"]',
    ageMonths: 50,
    energy: 2,
    independence: 5,
    noise: 1,
    friendliness: 4,
    grooming: 1,
    trainability: 4,
    specialNeeds: false,
    childFit: null,
    petFit: null,
  },
];

export interface AxisContrastCase {
  name: string;
  label: string;
  key: keyof Answers;
  value: string;
  targetAxis: DimensionId;
  focusPetId: string;
  maxAfterTotal?: number;
  maxAfterAxisScore?: number;
}

export const AXIS_CONTRAST_CASES: readonly AxisContrastCase[] = [
  {
    name: "hours",
    label: "在家時間（>8h → <4h）",
    key: "hours",
    value: "0",
    targetAxis: "routine",
    focusPetId: "syn-axis-02",
  },
  {
    name: "play",
    label: "陪玩時間（45+分 → 15分以下，活力5）",
    key: "play",
    value: "0",
    targetAxis: "activity",
    focusPetId: "syn-axis-01",
    maxAfterTotal: 89,
    maxAfterAxisScore: 12,
  },
  {
    name: "noise",
    label: "聲量耐受（60+分 → 5分以下，聲量5）",
    key: "noise",
    value: "0",
    targetAxis: "noise",
    focusPetId: "syn-axis-03",
  },
  {
    name: "groom",
    label: "梳理頻率（每天 → 每週，梳理需求5）",
    key: "groom",
    value: "0",
    targetAxis: "care",
    focusPetId: "syn-axis-04",
  },
  {
    name: "kids",
    label: "幼兒相容（無幼兒 → 有幼兒，兒童不相容）",
    key: "kids",
    value: "1",
    targetAxis: "household",
    focusPetId: "syn-axis-05",
  },
];

export function buildFullAxisCandidates(count: number): AxisSyntheticCandidate[] {
  const sizes = ["S", "M", "L"] as const;
  const tri = [true, false, null] as const;
  return Array.from({ length: count }, (_, idx) => {
    const isCat = idx % 2 === 0;
    return {
      id: `syn-full-${String(idx + 1).padStart(3, "0")}`,
      status: "AVAILABLE",
      species: isCat ? "CAT" : "DOG",
      size: sizes[idx % sizes.length],
      breed: isCat ? "合成貓" : "合成犬",
      coatColors: '["橘色"]',
      ageMonths: 6 + ((idx * 7) % 120),
      energy: (idx % 5) + 1,
      independence: ((idx + 1) % 5) + 1,
      noise: ((idx + 2) % 5) + 1,
      friendliness: ((idx + 3) % 5) + 1,
      grooming: ((idx + 4) % 5) + 1,
      trainability: ((idx * 2) % 5) + 1,
      specialNeeds: idx % 11 === 0,
      childFit: tri[idx % 3],
      petFit: tri[(idx + 1) % 3],
    };
  });
}

function toScoreInputs(
  candidates: readonly AxisSyntheticCandidate[],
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

export interface AxisContrastReport {
  name: string;
  targetAxis: DimensionId;
  focusPetId: string;
  provider: "llm" | "rules";
  durationMs: number;
  beforeDims: readonly [number, number, number, number, number] | null;
  afterDims: readonly [number, number, number, number, number] | null;
  beforeTotal: number | null;
  afterTotal: number | null;
  targetDelta: number | null;
  maxNonTargetDrift: number | null;
  allPetsMaxNonTargetDrift: number | null;
  beforeReason: string | null;
  afterReason: string | null;
  directionOk: boolean;
  failureReason?: string;
}

export interface AxisFullTopItem {
  petId: string;
  fitScore: number;
  hard: boolean;
  dimensions: readonly [number, number, number, number, number] | null;
}

export interface AxisCheckResult {
  exitCode: number;
  mode: "contrast" | "full";
  scenario?: AxisFullScenario;
  candidateCount: number;
  fetchCalls: number;
  requestCap: number;
  totalDurationMs: number;
  errorCount: number;
  provider: "llm" | "rules" | "none";
  contrasts: AxisContrastReport[];
  batchCount?: number;
  all18Count?: number;
  all20Count?: number;
  rawTop5?: AxisFullTopItem[];
  top5?: AxisFullTopItem[];
  diversityComparisonCount?: number;
  errorCategory?: string;
}

export interface AxisCheckOptions {
  args?: readonly string[];
  env?: Readonly<Record<string, string | undefined>>;
  fetchImpl?: typeof fetch;
  log?: (line: string) => void;
  errorLog?: (line: string) => void;
  overallTimeoutMs?: number;
  maxConcurrency?: number;
}

function shortReason(text: string | undefined): string | null {
  if (!text) return null;
  return text.length > 52 ? `${text.slice(0, 52)}…` : text;
}

function getTotal(
  res: AiScoringResult,
  petId: string,
): number | null {
  const row = res.rankings.find((r) => r.petId === petId);
  return row ? row.fitScore : null;
}

export async function runIaiAxisCheck(
  options: AxisCheckOptions = {},
): Promise<AxisCheckResult> {
  const args = options.args ?? process.argv.slice(2);
  const env = options.env ?? process.env;
  const log = options.log ?? ((line: string) => console.log(line));
  const errorLog = options.errorLog ?? ((line: string) => console.error(line));
  const isFull = args.includes("--full");
  const isTypical = args.includes("--typical");
  const isShort = args.includes("--short");
  const mode: "contrast" | "full" = isFull ? "full" : "contrast";
  if ((isTypical && isShort) || ((!isFull) && (isTypical || isShort))) {
    errorLog("[拒絕呼叫] --typical 與 --short 僅可單獨搭配 --full 使用，未發出任何網路請求。");
    return {
      exitCode: 1,
      mode,
      candidateCount: isFull
        ? FULL_AXIS_SYNTHETIC_COUNT
        : AXIS_FIXED_CANDIDATES.length,
      fetchCalls: 0,
      requestCap: 0,
      totalDurationMs: 0,
      errorCount: 0,
      provider: "none",
      contrasts: [],
      errorCategory: "invalid_scenario_flags",
    };
  }
  const scenario: AxisFullScenario = isShort
    ? "short"
    : isTypical
      ? "typical"
      : "base";
  const fullAnswers = buildAxisScenarioAnswers(scenario);

  const apiKey = env.IAI_API_KEY?.trim();
  if (!apiKey) {
    errorLog("[拒絕呼叫] 缺少 process.env.IAI_API_KEY，未發出任何網路請求。");
    return {
      exitCode: 1,
      mode,
      candidateCount: isFull
        ? FULL_AXIS_SYNTHETIC_COUNT
        : AXIS_FIXED_CANDIDATES.length,
      fetchCalls: 0,
      requestCap: 0,
      totalDurationMs: 0,
      errorCount: 0,
      provider: "none",
      contrasts: [],
      errorCategory: "missing_key",
    };
  }

  const baseFetch = options.fetchImpl ?? globalThis.fetch;
  const maxConcurrency =
    options.maxConcurrency ?? PRODUCTION_SCORE_OPTIONS.maxConcurrency;
  const overallTimeoutMs =
    options.overallTimeoutMs ?? PRODUCTION_SCORE_OPTIONS.overallTimeoutMs;
  const fullCandidates = isFull
    ? buildFullAxisCandidates(FULL_AXIS_SYNTHETIC_COUNT)
    : [];
  const fullScoreInputs = isFull ? toScoreInputs(fullCandidates) : [];
  const fixedScoreInputs = isFull ? [] : toScoreInputs(AXIS_FIXED_CANDIDATES);
  const requestCap = isFull
    ? buildSingleAxisBatchPlan({
        answers: fullAnswers,
        petIds: fullCandidates.map((c) => c.id),
        candidates: fullScoreInputs,
        batchSize: SCORE_BATCH_SIZE,
      }).totalBatches * 2
    : [
        AXIS_BASE_ANSWERS,
        ...AXIS_CONTRAST_CASES.map((c) => ({
          ...AXIS_BASE_ANSWERS,
          [c.key]: c.value,
        })),
      ].reduce(
        (sum, ans) =>
          sum +
          buildSingleAxisBatchPlan({
            answers: ans,
            petIds: AXIS_FIXED_CANDIDATES.map((p) => p.id),
            candidates: fixedScoreInputs,
            batchSize: SCORE_BATCH_SIZE,
          }).totalBatches,
        0,
      ) * 2;

  let fetchCalls = 0;
  const metas: IaiCallMeta[] = [];
  const errors: IaiErrorCategory[] = [];

  const guardedFetch: typeof fetch = async (input, init) => {
    if (fetchCalls >= requestCap) {
      throw new IaiProviderError("network", false, 0);
    }
    fetchCalls += 1;
    return baseFetch(input, init);
  };

  const provider = createIaiScoreProvider({
    apiKey,
    fetchImpl: guardedFetch,
    timeoutMs: overallTimeoutMs,
    onMeta: (meta) => metas.push(meta),
    onError: (category) => errors.push(category),
  });

  const startedTotal = Date.now();

  if (isFull) {
    const candidates = fullCandidates;
    const baseRanked = rankPets(fullAnswers, candidates, {}, "zh-TW");
    const res = await scoreCandidatesWithAi({
      answers: fullAnswers,
      baseRanked,
      candidates: fullScoreInputs,
      provider,
      model: IAI_MODEL,
      options: {
        ...PRODUCTION_SCORE_OPTIONS,
        maxConcurrency,
        overallTimeoutMs,
        useCache: false,
      },
    });
    const totalDurationMs = Date.now() - startedTotal;
    const scores = res.rankings.map((r) => r.fitScore);
    const minScore = scores.length > 0 ? Math.min(...scores) : 0;
    const maxScore = scores.length > 0 ? Math.max(...scores) : 0;
    const avgScore =
      scores.length > 0
        ? (scores.reduce((s, v) => s + v, 0) / scores.length).toFixed(1)
        : "0.0";
    const uniqueCount = new Set(scores).size;
    const buckets = {
      "90-100": scores.filter((s) => s >= 90).length,
      "80-89": scores.filter((s) => s >= 80 && s <= 89).length,
      "60-79": scores.filter((s) => s >= 60 && s <= 79).length,
      "46-59": scores.filter((s) => s >= 46 && s <= 59).length,
      "20-45": scores.filter((s) => s >= 20 && s <= 45).length,
      "0-19": scores.filter((s) => s < 20).length,
    };
    let all18Count = 0;
    let all20Count = 0;
    if (res.dimensionsById) {
      for (const dims of res.dimensionsById.values()) {
        if (dims.every((v) => v === 18)) all18Count += 1;
        if (dims.every((v) => v === 20)) all20Count += 1;
      }
    }
    const rawTop5: AxisFullTopItem[] = res.rankings.slice(0, 5).map((r) => ({
      petId: r.petId,
      fitScore: r.fitScore,
      hard: r.hard,
      dimensions: res.dimensionsById?.get(r.petId) ?? null,
    }));
    const batchCandidates = res.dimensionsById
      ? res.rankings.map((item) => {
          const dims = res.dimensionsById?.get(item.petId);
          return dims ? { ...item, dimensionSignature: dims.join(",") } : item;
        })
      : res.rankings;
    const batch = selectMatchBatch(batchCandidates, { limit: 5 });
    const diversityComparisonCount = batch.rotation.diversityComparisonCount ?? 0;
    const top5: AxisFullTopItem[] = batch.selected.map((r) => ({
      petId: r.petId,
      fitScore: r.fitScore,
      hard: r.hard,
      dimensions: res.dimensionsById?.get(r.petId) ?? null,
    }));
    const withinBudget = totalDurationMs <= CLIENT_TOTAL_BUDGET_MS;
    const promptTokens = metas.reduce(
      (s, m) => s + (m.usage?.promptTokens ?? 0),
      0,
    );
    const completionTokens = metas.reduce(
      (s, m) => s + (m.usage?.completionTokens ?? 0),
      0,
    );

    log(`模型：${IAI_MODEL} | 模式：full/${scenario} (${candidates.length} 隻合成毛孩，分軸去重，快取關閉)`);
    log(
      `設定：batchSize=${SCORE_BATCH_SIZE} maxConcurrency=${maxConcurrency} timeoutMs=${overallTimeoutMs}`,
    );
    log(
      `耗時：${totalDurationMs} ms | 105s 預算內：${withinBudget ? "是" : "否"} | 批次：${res.batchCount} | 請求：${fetchCalls}/${requestCap}`,
    );
    log(
      `HTTP 狀態：${metas.map((m) => m.status).join(",") || "無"} | 錯誤數：${errors.length} | 錯誤分類：${summarizeSafeErrors(errors)}`,
    );
    log(`usage：prompt=${promptTokens}, completion=${completionTokens}`);
    log(
      `分數分布：min=${minScore} max=${maxScore} avg=${avgScore} unique=${uniqueCount} | 90-100:${buckets["90-100"]} 80-89:${buckets["80-89"]} 60-79:${buckets["60-79"]} 46-59:${buckets["46-59"]} 20-45:${buckets["20-45"]} 0-19:${buckets["0-19"]}`,
    );
    log(`全18隻數：${all18Count}/${candidates.length} | 全20隻數：${all20Count}/${candidates.length}`);
    log("原始前 5 五項：");
    for (let i = 0; i < rawTop5.length; i++) {
      const item = rawTop5[i];
      const dimsLabel = item.dimensions ? `[${item.dimensions.join(",")}]` : "無分項";
      log(
        `  [原${i + 1}] ${item.petId} | 總分=${item.fitScore} | hard=${item.hard ? "是" : "否"} | 五項=${dimsLabel}`,
      );
    }
    log(`推薦前 5 五項：（diversityComparisonCount=${diversityComparisonCount}）`);
    for (let i = 0; i < top5.length; i++) {
      const item = top5[i];
      const dimsLabel = item.dimensions ? `[${item.dimensions.join(",")}]` : "無分項";
      log(
        `  ${i + 1}. ${item.petId} | 總分=${item.fitScore} | hard=${item.hard ? "是" : "否"} | 五項=${dimsLabel}`,
      );
    }

    if (res.provider !== "llm" || !res.axisChoicesById || !withinBudget) {
      const reason = safeErrorCategory(
        res.fallbackReason ??
          (!res.axisChoicesById
            ? "missing_axis_choices"
            : !withinBudget
              ? "over_budget"
              : "unknown_error"),
      );
      errorLog(`[失敗] provider=${res.provider} reason=${reason} errors=${summarizeSafeErrors(errors)}`);
      return {
        exitCode: 1,
        mode,
        scenario,
        candidateCount: candidates.length,
        fetchCalls,
        requestCap,
        totalDurationMs,
        errorCount: errors.length,
        provider: res.provider,
        batchCount: res.batchCount,
        all18Count,
        all20Count,
        rawTop5,
        top5,
        diversityComparisonCount,
        contrasts: [],
        errorCategory: reason,
      };
    }

    log(`[成功] provider=llm choices=${res.axisChoicesById.size}/${candidates.length}`);
    return {
      exitCode: 0,
      mode,
      scenario,
      candidateCount: candidates.length,
      fetchCalls,
      requestCap,
      totalDurationMs,
      errorCount: errors.length,
      provider: "llm",
      batchCount: res.batchCount,
      all18Count,
      all20Count,
      rawTop5,
      top5,
      diversityComparisonCount,
      contrasts: [],
    };
  }

  // Contrast mode: fixed 6 synthetic candidates, baseline + 5 single-variable contrasts
  const scoreInputs = fixedScoreInputs;
  const runSingle = async (answers: Answers) => {
    const baseRanked = rankPets(answers, AXIS_FIXED_CANDIDATES, {}, "zh-TW");
    const t0 = Date.now();
    const res = await scoreCandidatesWithAi({
      answers,
      baseRanked,
      candidates: scoreInputs,
      provider,
      model: IAI_MODEL,
      options: {
        ...PRODUCTION_SCORE_OPTIONS,
        maxConcurrency,
        overallTimeoutMs,
        useCache: false,
      },
    });
    return { res, durationMs: Date.now() - t0 };
  };

  log(`模型：${IAI_MODEL} | 模式：contrast (固定 ${AXIS_FIXED_CANDIDATES.length} 隻合成毛孩，快取關閉)`);
  log(
    `設定：batchSize=${SCORE_BATCH_SIZE} maxConcurrency=${maxConcurrency} timeoutMs=${overallTimeoutMs}`,
  );

  const baseline = await runSingle(AXIS_BASE_ANSWERS);
  if (baseline.res.provider !== "llm" || !baseline.res.axisChoicesById) {
    const reason = safeErrorCategory(
      baseline.res.fallbackReason ?? "baseline_missing_axis_choices",
    );
    errorLog(
      `[失敗] 基準回退或無效：provider=${baseline.res.provider} reason=${reason} errors=${summarizeSafeErrors(errors)}`,
    );
    return {
      exitCode: 1,
      mode,
      candidateCount: AXIS_FIXED_CANDIDATES.length,
      fetchCalls,
      requestCap,
      totalDurationMs: Date.now() - startedTotal,
      errorCount: errors.length,
      provider: baseline.res.provider,
      contrasts: [],
      errorCategory: reason,
    };
  }
  log(`基準完成：${baseline.durationMs} ms | provider=llm`);

  const reports: AxisContrastReport[] = [];
  let allPassed = true;

  for (const c of AXIS_CONTRAST_CASES) {
    const variantAnswers: Answers = { ...AXIS_BASE_ANSWERS, [c.key]: c.value };
    const variant = await runSingle(variantAnswers);
    const axisIdx = DIMENSION_IDS.indexOf(c.targetAxis);
    const bDims = baseline.res.dimensionsById?.get(c.focusPetId) ?? null;
    const aDims = variant.res.dimensionsById?.get(c.focusPetId) ?? null;
    const bTotal = getTotal(baseline.res, c.focusPetId);
    const aTotal = getTotal(variant.res, c.focusPetId);
    const bChoice = baseline.res.axisChoicesById?.get(c.focusPetId)?.[axisIdx];
    const aChoice = variant.res.axisChoicesById?.get(c.focusPetId)?.[axisIdx];

    let targetDelta: number | null = null;
    let maxNonTargetDrift: number | null = null;
    let allPetsMaxNonTargetDrift: number | null = null;
    let directionOk = false;
    let failureReason: string | undefined;

    if (variant.res.provider !== "llm" || !variant.res.axisChoicesById) {
      failureReason = safeErrorCategory(
        variant.res.fallbackReason ?? "fallback_to_rules",
      );
    } else if (!bDims || !aDims || !baseline.res.dimensionsById || !variant.res.dimensionsById) {
      failureReason = "missing_dimensions";
    } else {
      targetDelta = aDims[axisIdx] - bDims[axisIdx];
      let focusDrift = 0;
      for (let i = 0; i < 5; i++) {
        if (i === axisIdx) continue;
        focusDrift = Math.max(focusDrift, Math.abs(aDims[i] - bDims[i]));
      }
      maxNonTargetDrift = focusDrift;
      let allDrift = 0;
      for (const pet of AXIS_FIXED_CANDIDATES) {
        const pb = baseline.res.dimensionsById.get(pet.id);
        const pa = variant.res.dimensionsById.get(pet.id);
        if (!pb || !pa) {
          allDrift = Number.POSITIVE_INFINITY;
          break;
        }
        for (let i = 0; i < 5; i++) {
          if (i === axisIdx) continue;
          allDrift = Math.max(allDrift, Math.abs(pa[i] - pb[i]));
        }
      }
      allPetsMaxNonTargetDrift = Number.isFinite(allDrift) ? allDrift : null;
      const dropped = targetDelta < 0;
      const zeroNonTargetDrift = focusDrift === 0 && allDrift === 0;
      const totalCapOk =
        c.maxAfterTotal === undefined ||
        (aTotal !== null && aTotal <= c.maxAfterTotal);
      const axisCapOk =
        c.maxAfterAxisScore === undefined ||
        aDims[axisIdx] <= c.maxAfterAxisScore;
      directionOk = dropped && zeroNonTargetDrift && totalCapOk && axisCapOk;
      if (!dropped) failureReason = "target_axis_did_not_drop";
      else if (!zeroNonTargetDrift) failureReason = "non_target_drift";
      else if (!axisCapOk) failureReason = "target_axis_above_limit";
      else if (!totalCapOk) failureReason = "total_score_above_limit";
    }

    if (!directionOk) allPassed = false;

    const report: AxisContrastReport = {
      name: c.name,
      targetAxis: c.targetAxis,
      focusPetId: c.focusPetId,
      provider: variant.res.provider,
      durationMs: variant.durationMs,
      beforeDims: bDims,
      afterDims: aDims,
      beforeTotal: bTotal,
      afterTotal: aTotal,
      targetDelta,
      maxNonTargetDrift,
      allPetsMaxNonTargetDrift,
      beforeReason: shortReason(bChoice?.reasonZh),
      afterReason: shortReason(aChoice?.reasonZh),
      directionOk,
      ...(failureReason ? { failureReason } : {}),
    };
    reports.push(report);

    const dimsText =
      bDims && aDims
        ? `[${bDims.join(",")}] → [${aDims.join(",")}]`
        : "無分項";
    log(
      `${directionOk ? "[PASS]" : "[FAIL]"} ${c.label} | ${c.focusPetId} | 軸=${c.targetAxis} Δ=${targetDelta ?? "N/A"} | 焦點非目標最大漂移=${maxNonTargetDrift ?? "N/A"} | 全部6隻非目標最大漂移=${allPetsMaxNonTargetDrift ?? "N/A"} | ${dimsText} | 總分=${bTotal ?? "?"}→${aTotal ?? "?"} | ${variant.durationMs}ms${failureReason ? ` (${failureReason})` : ""}`,
    );
    if (bChoice && aChoice) {
      log(
        `  理由：前(${bChoice.code}) ${shortReason(bChoice.reasonZh)} ｜ 後(${aChoice.code}) ${shortReason(aChoice.reasonZh)}`,
      );
    }
  }

  const totalDurationMs = Date.now() - startedTotal;
  const promptTokens = metas.reduce(
    (s, m) => s + (m.usage?.promptTokens ?? 0),
    0,
  );
  const completionTokens = metas.reduce(
    (s, m) => s + (m.usage?.completionTokens ?? 0),
    0,
  );
  log(
    `總耗時：${totalDurationMs} ms | 請求：${fetchCalls}/${requestCap} | 錯誤數：${errors.length} | 錯誤分類：${summarizeSafeErrors(errors)} | usage：prompt=${promptTokens}, completion=${completionTokens}`,
  );
  log(
    `HTTP 狀態：${metas.map((m) => m.status).join(",") || "無"}`,
  );

  if (!allPassed) {
    const firstErr = safeErrorCategory(
      reports.find((r) => !r.directionOk)?.failureReason,
    );
    errorLog(
      `[失敗] 至少一項單變因對照回退規則或方向不符（首要分類：${firstErr}）。`,
    );
    return {
      exitCode: 1,
      mode,
      candidateCount: AXIS_FIXED_CANDIDATES.length,
      fetchCalls,
      requestCap,
      totalDurationMs,
      errorCount: errors.length,
      provider: "llm",
      contrasts: reports,
      errorCategory: firstErr,
    };
  }

  log("[成功] 基準與五項單變因對照皆通過方向與全部6隻非目標零漂移驗證。");
  return {
    exitCode: 0,
    mode,
    candidateCount: AXIS_FIXED_CANDIDATES.length,
    fetchCalls,
    requestCap,
    totalDurationMs,
    errorCount: errors.length,
    provider: "llm",
    contrasts: reports,
  };
}

const isMain =
  typeof process.argv[1] === "string" &&
  path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);

if (isMain) {
  runIaiAxisCheck()
    .then((res) => {
      process.exitCode = res.exitCode;
    })
    .catch(() => {
      console.error("[失敗] 執行發生未預期錯誤（已隱藏細節以保護機密）。");
      process.exitCode = 1;
    });
}
