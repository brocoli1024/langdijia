import path from "node:path";
import { fileURLToPath } from "node:url";
import type { Answers } from "../src/features/forms/fields";
import {
  DIMENSION_IDS,
  type DimensionId,
  type DimensionScores,
} from "../src/lib/matching/dimensions";
import { rankPets } from "../src/lib/matching/engine";
import {
  ORDINAL_LIFESTYLE_SPECS,
  ORDINAL_SPEC_BY_KEY,
  type OrdinalLifestyleKey,
} from "../src/lib/matching/ordered-rubric";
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
  clearMatchScoreCache,
  createIaiScoreProvider,
  scoreCandidatesWithAi,
  type ScoreCandidateInput,
} from "../src/server/ai/match-scoring";
import {
  FULL_AXIS_SYNTHETIC_COUNT,
  buildAxisScenarioAnswers,
  buildFullAxisCandidates,
  type AxisSyntheticCandidate,
} from "./test-iai-axis";

const SAFE_ERROR_CATEGORIES = new Set<string>([
  "missing_key",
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
  "ordinal_inversion",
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

export interface OrdinalComparisonSpec {
  key: OrdinalLifestyleKey;
  axis: DimensionId;
  /** Higher/looser capability value (baseline side of drop check). */
  looser: string;
  /** Lower/stricter capability value (must NOT score higher than `looser`). */
  stricter: string;
}

export interface OrdinalStepRun {
  key: OrdinalLifestyleKey;
  value: string;
  provider: "llm" | "rules";
  durationMs: number;
  fetchCalls: number;
  scoresById: Map<string, number>;
  dimsById: Map<string, DimensionScores>;
  fallbackReason?: string;
}

export interface OrdinalPairReport {
  key: OrdinalLifestyleKey;
  axis: DimensionId;
  looserValue: string;
  stricterValue: string;
  comparedCount: number;
  totalUpCount: number;
  totalSameCount: number;
  totalDownCount: number;
  targetInversionCount: number;
  nonTargetDriftCount: number;
  maxNonTargetDrift: number;
  requestCount: number;
  durationMs: number;
}

export interface OrdinalCheckOptions {
  env?: Readonly<Record<string, string | undefined>>;
  fetchImpl?: typeof fetch;
  log?: (line: string) => void;
  errorLog?: (line: string) => void;
  overallTimeoutMs?: number;
  maxConcurrency?: number;
}

export interface OrdinalCheckResult {
  exitCode: number;
  candidateCount: number;
  fetchCalls: number;
  requestCap: number;
  totalDurationMs: number;
  errorCount: number;
  fallbackCount: number;
  totalInversions: number;
  totalNonTargetDrift: number;
  reports: OrdinalPairReport[];
  errorCategory?: string;
}

/**
 * Returns the ordered sequence of fields to probe:
 * `groom` first (每日/隔天/每週 on the typical short-play base), followed by all
 * other 10 ordinal lifestyle fields across every adjacent ordered tier.
 */
export function buildOrdinalProbeOrder(): OrdinalLifestyleKey[] {
  const rest = ORDINAL_LIFESTYLE_SPECS.map((s) => s.key).filter(
    (k) => k !== "groom",
  );
  return ["groom", ...rest];
}

function buildTypicalShortBase(): Answers {
  return buildAxisScenarioAnswers("short");
}

function comparePair(
  spec: OrdinalComparisonSpec,
  looser: OrdinalStepRun,
  stricter: OrdinalStepRun,
  petIds: readonly string[],
): OrdinalPairReport {
  const axisIdx = DIMENSION_IDS.indexOf(spec.axis);
  let comparedCount = 0;
  let totalUpCount = 0;
  let totalSameCount = 0;
  let totalDownCount = 0;
  let targetInversionCount = 0;
  let nonTargetDriftCount = 0;
  let maxNonTargetDrift = 0;

  for (const id of petIds) {
    const aTotal = looser.scoresById.get(id);
    const bTotal = stricter.scoresById.get(id);
    const aDims = looser.dimsById.get(id);
    const bDims = stricter.dimsById.get(id);
    if (aTotal === undefined || bTotal === undefined || !aDims || !bDims) {
      continue;
    }
    comparedCount += 1;
    if (bTotal > aTotal) totalUpCount += 1;
    else if (bTotal < aTotal) totalDownCount += 1;
    else totalSameCount += 1;

    if (bDims[axisIdx] > aDims[axisIdx]) {
      targetInversionCount += 1;
    }

    let petDrift = 0;
    for (let i = 0; i < 5; i++) {
      if (i === axisIdx) continue;
      petDrift = Math.max(petDrift, Math.abs(bDims[i] - aDims[i]));
    }
    if (petDrift > 0) {
      nonTargetDriftCount += 1;
      maxNonTargetDrift = Math.max(maxNonTargetDrift, petDrift);
    }
  }

  return {
    key: spec.key,
    axis: spec.axis,
    looserValue: spec.looser,
    stricterValue: spec.stricter,
    comparedCount,
    totalUpCount,
    totalSameCount,
    totalDownCount,
    targetInversionCount,
    nonTargetDriftCount,
    maxNonTargetDrift,
    requestCount: stricter.fetchCalls,
    durationMs: stricter.durationMs,
  };
}

export async function runIaiOrdinalCheck(
  options: OrdinalCheckOptions = {},
): Promise<OrdinalCheckResult> {
  const env = options.env ?? process.env;
  const log = options.log ?? ((line: string) => console.log(line));
  const errorLog = options.errorLog ?? ((line: string) => console.error(line));
  const candidates = buildFullAxisCandidates(FULL_AXIS_SYNTHETIC_COUNT);
  const scoreInputs = toScoreInputs(candidates);
  const petIds = candidates.map((c) => c.id);
  const baseAnswers = buildTypicalShortBase();
  const fieldOrder = buildOrdinalProbeOrder();

  const apiKey = env.IAI_API_KEY?.trim();
  if (!apiKey) {
    errorLog("[拒絕呼叫] 缺少 process.env.IAI_API_KEY，未發出任何網路請求。");
    return {
      exitCode: 1,
      candidateCount: candidates.length,
      fetchCalls: 0,
      requestCap: 0,
      totalDurationMs: 0,
      errorCount: 0,
      fallbackCount: 0,
      totalInversions: 0,
      totalNonTargetDrift: 0,
      reports: [],
      errorCategory: "missing_key",
    };
  }

  const baseFetch = options.fetchImpl ?? globalThis.fetch;
  const maxConcurrency =
    options.maxConcurrency ?? PRODUCTION_SCORE_OPTIONS.maxConcurrency;
  const overallTimeoutMs =
    options.overallTimeoutMs ?? PRODUCTION_SCORE_OPTIONS.overallTimeoutMs;

  // Compute safe request cap strictly from unique uncached axis items across all variants (x2 for 1 retry).
  const seenItemKeys = new Set<string>();
  let totalUniqueBatches = 0;
  for (const key of fieldOrder) {
    const spec = ORDINAL_SPEC_BY_KEY[key];
    const descValues = [...spec.orderedValues].reverse();
    for (const val of descValues) {
      const answers: Answers = { ...baseAnswers, [key]: val };
      const plan = buildSingleAxisBatchPlan({
        answers,
        petIds,
        candidates: scoreInputs,
        batchSize: SCORE_BATCH_SIZE,
      });
      for (const axis of DIMENSION_IDS) {
        const uncached = plan.uniqueItemsByAxis[axis].filter(
          (item) => !seenItemKeys.has(item.key),
        );
        for (const item of uncached) seenItemKeys.add(item.key);
        totalUniqueBatches += Math.ceil(uncached.length / SCORE_BATCH_SIZE);
      }
    }
  }
  const requestCap = Math.max(10, totalUniqueBatches * 2);

  let fetchCalls = 0;
  let stepFetchCalls = 0;
  const metas: IaiCallMeta[] = [];
  const errors: IaiErrorCategory[] = [];

  const guardedFetch: typeof fetch = async (input, init) => {
    if (fetchCalls >= requestCap) {
      throw new IaiProviderError("network", false, 0);
    }
    fetchCalls += 1;
    stepFetchCalls += 1;
    return baseFetch(input, init);
  };

  const provider = createIaiScoreProvider({
    apiKey,
    fetchImpl: guardedFetch,
    timeoutMs: overallTimeoutMs,
    onMeta: (meta) => metas.push(meta),
    onError: (category) => errors.push(category),
  });

  log(
    `模型：${IAI_MODEL} | 模式：ordinal-monotonicity (${fieldOrder.length} 欄位 × ${candidates.length} 隻合成毛孩，typical 短陪玩基準，僅共用本次執行內未變軸快取)`,
  );
  log(
    `設定：batchSize=${SCORE_BATCH_SIZE} maxConcurrency=${maxConcurrency} timeoutMs=${overallTimeoutMs} uniqueBatches=${totalUniqueBatches} requestCap=${requestCap}`,
  );
  log("備註：money=0（規劃中）依規約視為未知，不納入有序金額級距比較。");

  clearMatchScoreCache();
  const startedTotal = Date.now();
  const reports: OrdinalPairReport[] = [];
  let fallbackCount = 0;
  let firstErrorCategory: string | undefined;

  try {
    const runVariant = async (
      key: OrdinalLifestyleKey,
      value: string,
    ): Promise<OrdinalStepRun> => {
      const answers: Answers = { ...baseAnswers, [key]: value };
      const baseRanked = rankPets(answers, candidates, {}, "zh-TW");
      stepFetchCalls = 0;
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
          useCache: true,
          cacheTtlMs: 30 * 60_000,
          maxCacheEntries: 128,
        },
      });
      const durationMs = Date.now() - t0;

      const scoresById = new Map<string, number>();
      const dimsById = new Map<string, DimensionScores>();
      for (const r of res.rankings) {
        scoresById.set(r.petId, r.fitScore);
        const dims = res.dimensionsById?.get(r.petId);
        if (dims) {
          dimsById.set(r.petId, [dims[0], dims[1], dims[2], dims[3], dims[4]]);
        }
      }

      if (res.provider !== "llm" || dimsById.size !== candidates.length) {
        fallbackCount += 1;
        if (!firstErrorCategory) {
          firstErrorCategory = safeErrorCategory(
            res.fallbackReason ??
              (res.provider !== "llm"
                ? "fallback_to_rules"
                : "missing_dimensions"),
          );
        }
      }

      return {
        key,
        value,
        provider: res.provider,
        durationMs,
        fetchCalls: stepFetchCalls,
        scoresById,
        dimsById,
        ...(res.fallbackReason
          ? { fallbackReason: safeErrorCategory(res.fallbackReason) }
          : {}),
      };
    };

    for (const key of fieldOrder) {
      const spec = ORDINAL_SPEC_BY_KEY[key];
      // Run from looser/higher capability to stricter/lower capability (e.g. groom: 2 -> 1 -> 0).
      const descValues = [...spec.orderedValues].reverse();
      let prevRun = await runVariant(key, descValues[0]);
      log(
        `[${key}:${descValues[0]}] 基準 (${spec.axis}) | provider=${prevRun.provider} | 請求=${prevRun.fetchCalls} | 耗時=${prevRun.durationMs}ms`,
      );
      if (prevRun.provider !== "llm") {
        errorLog(
          `[失敗] ${key}:${descValues[0]} 回退規則：reason=${prevRun.fallbackReason ?? "fallback_to_rules"}`,
        );
        break;
      }

      for (let i = 1; i < descValues.length; i++) {
        const nextVal = descValues[i];
        const nextRun = await runVariant(key, nextVal);
        if (nextRun.provider !== "llm") {
          errorLog(
            `[失敗] ${key}:${nextVal} 回退規則：reason=${nextRun.fallbackReason ?? "fallback_to_rules"}`,
          );
          break;
        }
        const cmp = comparePair(
          { key, axis: spec.axis, looser: prevRun.value, stricter: nextVal },
          prevRun,
          nextRun,
          petIds,
        );
        reports.push(cmp);
        log(
          `  ${key} ${cmp.looserValue}→${cmp.stricterValue} (${cmp.axis}) | 筆數=${cmp.comparedCount} | 總分升/平/降=${cmp.totalUpCount}/${cmp.totalSameCount}/${cmp.totalDownCount} | 目標軸反升=${cmp.targetInversionCount} | 非目標漂移=${cmp.nonTargetDriftCount} (max=${cmp.maxNonTargetDrift}) | 請求=${cmp.requestCount} | 耗時=${cmp.durationMs}ms`,
        );
        prevRun = nextRun;
      }
      if (fallbackCount > 0) break;
    }
  } finally {
    clearMatchScoreCache();
  }

  const totalDurationMs = Date.now() - startedTotal;
  const totalInversions = reports.reduce(
    (s, r) => s + r.targetInversionCount,
    0,
  );
  const totalNonTargetDrift = reports.reduce(
    (s, r) => s + r.nonTargetDriftCount,
    0,
  );
  const promptTokens = metas.reduce(
    (s, m) => s + (m.usage?.promptTokens ?? 0),
    0,
  );
  const completionTokens = metas.reduce(
    (s, m) => s + (m.usage?.completionTokens ?? 0),
    0,
  );
  log(
    `總結：比較組數=${reports.length} | 總耗時=${totalDurationMs} ms | 請求=${fetchCalls}/${requestCap} | 規則備援=${fallbackCount} | 目標軸反升=${totalInversions} | 非目標漂移=${totalNonTargetDrift} | 錯誤數=${errors.length} | 錯誤分類=${summarizeSafeErrors(errors)} | usage：prompt=${promptTokens}, completion=${completionTokens}`,
  );

  if (fallbackCount > 0) {
    return {
      exitCode: 1,
      candidateCount: candidates.length,
      fetchCalls,
      requestCap,
      totalDurationMs,
      errorCount: errors.length,
      fallbackCount,
      totalInversions,
      totalNonTargetDrift,
      reports,
      errorCategory: firstErrorCategory ?? "fallback_to_rules",
    };
  }

  if (totalInversions > 0) {
    errorLog(`[失敗] 偵測到目標軸反升：共 ${totalInversions} 筆。`);
    return {
      exitCode: 1,
      candidateCount: candidates.length,
      fetchCalls,
      requestCap,
      totalDurationMs,
      errorCount: errors.length,
      fallbackCount,
      totalInversions,
      totalNonTargetDrift,
      reports,
      errorCategory: "ordinal_inversion",
    };
  }

  if (totalNonTargetDrift > 0) {
    errorLog(`[失敗] 偵測到非目標軸漂移：共 ${totalNonTargetDrift} 筆。`);
    return {
      exitCode: 1,
      candidateCount: candidates.length,
      fetchCalls,
      requestCap,
      totalDurationMs,
      errorCount: errors.length,
      fallbackCount,
      totalInversions,
      totalNonTargetDrift,
      reports,
      errorCategory: "non_target_drift",
    };
  }

  log("[成功] 全部 11 項有序欄位皆使用 llm，無目標軸反升、無非目標漂移且無規則備援。");
  return {
    exitCode: 0,
    candidateCount: candidates.length,
    fetchCalls,
    requestCap,
    totalDurationMs,
    errorCount: errors.length,
    fallbackCount,
    totalInversions,
    totalNonTargetDrift,
    reports,
  };
}

const isMain =
  typeof process.argv[1] === "string" &&
  path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);

if (isMain) {
  runIaiOrdinalCheck()
    .then((res) => {
      process.exitCode = res.exitCode;
    })
    .catch(() => {
      console.error("[失敗] 執行發生未預期錯誤（已隱藏細節以保護機密）。");
      process.exitCode = 1;
    });
}
