import path from "node:path";
import { fileURLToPath } from "node:url";
import type { Answers } from "../src/features/forms/fields";
import type { DimensionScores } from "../src/lib/matching/dimensions";
import { rankPets } from "../src/lib/matching/engine";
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
  type ScoreCandidateInput,
} from "../src/server/ai/match-scoring";
import {
  CLIENT_TOTAL_BUDGET_MS,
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
  "missing_axis_choices",
  "activity_inversion",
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

export type PlayRoundId =
  | "base"
  | "typical-long"
  | "typical-mid"
  | "typical-short";

export interface PlayRoundSpec {
  id: PlayRoundId;
  label: string;
  answers: Answers;
}

export function buildPlayRoundSpecs(): PlayRoundSpec[] {
  const typicalBase = buildAxisScenarioAnswers("typical");
  return [
    {
      id: "base",
      label: "寬鬆 base (play=45+)",
      answers: buildAxisScenarioAnswers("base"),
    },
    {
      id: "typical-long",
      label: "typical 長 (play=45+)",
      answers: { ...typicalBase, play: "2" },
    },
    {
      id: "typical-mid",
      label: "typical 中 (play=15-45)",
      answers: { ...typicalBase, play: "1" },
    },
    {
      id: "typical-short",
      label: "typical 短 (play=<15)",
      answers: { ...typicalBase, play: "0" },
    },
  ];
}

export interface PlayRoundTopItem {
  petId: string;
  fitScore: number;
  hard: boolean;
  dimensions: DimensionScores | null;
}

export interface PlayRoundReport {
  id: PlayRoundId;
  label: string;
  provider: "llm" | "rules";
  durationMs: number;
  withinBudget: boolean;
  batchCount: number;
  fetchCalls: number;
  uniqueScoreCount: number;
  minScore: number;
  maxScore: number;
  avgScore: string;
  all20Count: number;
  rawTop5: PlayRoundTopItem[];
  top5: PlayRoundTopItem[];
  diversityComparisonCount: number;
  rawTop5UniqueScores: number;
  rawTop5UniqueDimCombos: number;
  top5UniqueScores: number;
  top5SameScorePairs: number;
  top5UniqueDimCombos: number;
  topScoreTieCount: number;
  scoresById: Map<string, number>;
  dimsById: Map<string, DimensionScores>;
  fallbackReason?: string;
}

export interface PlayPairComparison {
  fromId: PlayRoundId;
  toId: PlayRoundId;
  comparedCount: number;
  totalUpCount: number;
  totalSameCount: number;
  totalDownCount: number;
  activityInversionCount: number;
  otherAxisDriftCount: number;
  maxOtherAxisDrift: number;
}

export interface PlayCheckOptions {
  env?: Readonly<Record<string, string | undefined>>;
  fetchImpl?: typeof fetch;
  log?: (line: string) => void;
  errorLog?: (line: string) => void;
  overallTimeoutMs?: number;
  maxConcurrency?: number;
}

export interface PlayCheckResult {
  exitCode: number;
  candidateCount: number;
  fetchCalls: number;
  requestCap: number;
  totalDurationMs: number;
  errorCount: number;
  rounds: PlayRoundReport[];
  comparisons: PlayPairComparison[];
  errorCategory?: string;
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

function compareRounds(
  from: PlayRoundReport,
  to: PlayRoundReport,
  petIds: readonly string[],
): PlayPairComparison {
  let comparedCount = 0;
  let totalUpCount = 0;
  let totalSameCount = 0;
  let totalDownCount = 0;
  let activityInversionCount = 0;
  let otherAxisDriftCount = 0;
  let maxOtherAxisDrift = 0;

  for (const id of petIds) {
    const aTotal = from.scoresById.get(id);
    const bTotal = to.scoresById.get(id);
    const aDims = from.dimsById.get(id);
    const bDims = to.dimsById.get(id);
    if (aTotal === undefined || bTotal === undefined || !aDims || !bDims) {
      continue;
    }
    comparedCount += 1;
    if (bTotal > aTotal) totalUpCount += 1;
    else if (bTotal < aTotal) totalDownCount += 1;
    else totalSameCount += 1;

    if (bDims[1] > aDims[1]) {
      activityInversionCount += 1;
    }

    let petOtherDrift = 0;
    for (let i = 0; i < 5; i++) {
      if (i === 1) continue;
      petOtherDrift = Math.max(petOtherDrift, Math.abs(bDims[i] - aDims[i]));
    }
    if (petOtherDrift > 0) {
      otherAxisDriftCount += 1;
      maxOtherAxisDrift = Math.max(maxOtherAxisDrift, petOtherDrift);
    }
  }

  return {
    fromId: from.id,
    toId: to.id,
    comparedCount,
    totalUpCount,
    totalSameCount,
    totalDownCount,
    activityInversionCount,
    otherAxisDriftCount,
    maxOtherAxisDrift,
  };
}

export async function runIaiPlayCheck(
  options: PlayCheckOptions = {},
): Promise<PlayCheckResult> {
  const env = options.env ?? process.env;
  const log = options.log ?? ((line: string) => console.log(line));
  const errorLog = options.errorLog ?? ((line: string) => console.error(line));
  const candidates = buildFullAxisCandidates(FULL_AXIS_SYNTHETIC_COUNT);
  const scoreInputs = toScoreInputs(candidates);
  const petIds = candidates.map((c) => c.id);
  const roundSpecs = buildPlayRoundSpecs();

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
      rounds: [],
      comparisons: [],
      errorCategory: "missing_key",
    };
  }

  const baseFetch = options.fetchImpl ?? globalThis.fetch;
  const maxConcurrency =
    options.maxConcurrency ?? PRODUCTION_SCORE_OPTIONS.maxConcurrency;
  const overallTimeoutMs =
    options.overallTimeoutMs ?? PRODUCTION_SCORE_OPTIONS.overallTimeoutMs;

  const requestCap = roundSpecs.reduce(
    (sum, spec) =>
      sum +
      buildSingleAxisBatchPlan({
        answers: spec.answers,
        petIds,
        candidates: scoreInputs,
        batchSize: SCORE_BATCH_SIZE,
      }).totalBatches *
        2,
    0,
  );

  let fetchCalls = 0;
  let roundFetchCalls = 0;
  const metas: IaiCallMeta[] = [];
  const errors: IaiErrorCategory[] = [];

  const guardedFetch: typeof fetch = async (input, init) => {
    if (fetchCalls >= requestCap) {
      throw new IaiProviderError("network", false, 0);
    }
    fetchCalls += 1;
    roundFetchCalls += 1;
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
    `模型：${IAI_MODEL} | 模式：play-stability (4 輪 × ${candidates.length} 隻合成毛孩，快取關閉)`,
  );
  log(
    `設定：batchSize=${SCORE_BATCH_SIZE} maxConcurrency=${maxConcurrency} timeoutMs=${overallTimeoutMs} requestCap=${requestCap}`,
  );

  const startedTotal = Date.now();
  const rounds: PlayRoundReport[] = [];

  for (const spec of roundSpecs) {
    roundFetchCalls = 0;
    const baseRanked = rankPets(spec.answers, candidates, {}, "zh-TW");
    const t0 = Date.now();
    const res = await scoreCandidatesWithAi({
      answers: spec.answers,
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
    const durationMs = Date.now() - t0;
    const withinBudget = durationMs <= CLIENT_TOTAL_BUDGET_MS;

    const scoresById = new Map<string, number>();
    const dimsById = new Map<string, DimensionScores>();
    let all20Count = 0;
    for (const r of res.rankings) {
      scoresById.set(r.petId, r.fitScore);
      const dims = res.dimensionsById?.get(r.petId);
      if (dims) {
        dimsById.set(r.petId, [dims[0], dims[1], dims[2], dims[3], dims[4]]);
        if (dims.every((v) => v === 20)) all20Count += 1;
      }
    }

    const batchCandidates = res.dimensionsById
      ? res.rankings.map((item) => {
          const dims = res.dimensionsById?.get(item.petId);
          return dims ? { ...item, dimensionSignature: dims.join(",") } : item;
        })
      : res.rankings;
    const rawTop5: PlayRoundTopItem[] = res.rankings.slice(0, 5).map((r) => ({
      petId: r.petId,
      fitScore: r.fitScore,
      hard: r.hard,
      dimensions: dimsById.get(r.petId) ?? null,
    }));
    const batch = selectMatchBatch(batchCandidates, { limit: 5 });
    const picked = batch.selected;
    const diversityComparisonCount = batch.rotation.diversityComparisonCount ?? 0;
    const top5: PlayRoundTopItem[] = picked.map((r) => ({
      petId: r.petId,
      fitScore: r.fitScore,
      hard: r.hard,
      dimensions: dimsById.get(r.petId) ?? null,
    }));

    const scores = res.rankings.map((r) => r.fitScore);
    const minScore = scores.length > 0 ? Math.min(...scores) : 0;
    const maxScore = scores.length > 0 ? Math.max(...scores) : 0;
    const avgScore =
      scores.length > 0
        ? (scores.reduce((s, v) => s + v, 0) / scores.length).toFixed(1)
        : "0.0";
    const uniqueScoreCount = new Set(scores).size;
    const rawTop5UniqueScores = new Set(rawTop5.map((t) => t.fitScore)).size;
    const rawTop5UniqueDimCombos = new Set(
      rawTop5.map((t) => (t.dimensions ? t.dimensions.join(",") : "none")),
    ).size;
    const top5Scores = top5.map((t) => t.fitScore);
    const top5UniqueScores = new Set(top5Scores).size;
    const top5SameScorePairs = top5.length - top5UniqueScores;
    const top5UniqueDimCombos = new Set(
      top5.map((t) => (t.dimensions ? t.dimensions.join(",") : "none")),
    ).size;
    const topScoreTieCount = scores.filter((s) => s === maxScore).length;

    const report: PlayRoundReport = {
      id: spec.id,
      label: spec.label,
      provider: res.provider,
      durationMs,
      withinBudget,
      batchCount: res.batchCount,
      fetchCalls: roundFetchCalls,
      uniqueScoreCount,
      minScore,
      maxScore,
      avgScore,
      all20Count,
      rawTop5,
      top5,
      diversityComparisonCount,
      rawTop5UniqueScores,
      rawTop5UniqueDimCombos,
      top5UniqueScores,
      top5SameScorePairs,
      top5UniqueDimCombos,
      topScoreTieCount,
      scoresById,
      dimsById,
      ...(res.fallbackReason
        ? { fallbackReason: safeErrorCategory(res.fallbackReason) }
        : {}),
    };
    rounds.push(report);

    log(
      `[${spec.id}] ${spec.label} | provider=${res.provider} | ${durationMs}ms | 105s內=${withinBudget ? "是" : "否"} | 批次=${res.batchCount} 請求=${roundFetchCalls} | min=${minScore} max=${maxScore} avg=${avgScore} 不同總分=${uniqueScoreCount} 全20=${all20Count}/${candidates.length} 同最高分=${topScoreTieCount}`,
    );
    log(
      `  原始前5摘要：不同總分=${rawTop5UniqueScores} 不同五項組合=${rawTop5UniqueDimCombos}`,
    );
    for (let i = 0; i < rawTop5.length; i++) {
      const item = rawTop5[i];
      const dimsLabel = item.dimensions ? `[${item.dimensions.join(",")}]` : "無分項";
      log(
        `    [原${i + 1}] ${item.petId} | 總分=${item.fitScore} | hard=${item.hard ? "是" : "否"} | 五項=${dimsLabel}`,
      );
    }
    log(
      `  推薦前5摘要：不同總分=${top5UniqueScores} 重複同分=${top5SameScorePairs} 不同五項組合=${top5UniqueDimCombos} diversityComparisonCount=${diversityComparisonCount}`,
    );
    for (let i = 0; i < top5.length; i++) {
      const item = top5[i];
      const dimsLabel = item.dimensions ? `[${item.dimensions.join(",")}]` : "無分項";
      log(
        `    ${i + 1}. ${item.petId} | 總分=${item.fitScore} | hard=${item.hard ? "是" : "否"} | 五項=${dimsLabel}`,
      );
    }
  }

  const byId = new Map(rounds.map((r) => [r.id, r]));
  const longRound = byId.get("typical-long")!;
  const midRound = byId.get("typical-mid")!;
  const shortRound = byId.get("typical-short")!;
  const comparisons: PlayPairComparison[] = [
    compareRounds(longRound, midRound, petIds),
    compareRounds(midRound, shortRound, petIds),
    compareRounds(longRound, shortRound, petIds),
  ];

  log("同 ID 216 隻三段比較（長→中、中→短、長→短）：");
  for (const cmp of comparisons) {
    log(
      `  ${cmp.fromId} → ${cmp.toId} | 筆數=${cmp.comparedCount} | 總分升/平/降=${cmp.totalUpCount}/${cmp.totalSameCount}/${cmp.totalDownCount} | 活動反升=${cmp.activityInversionCount} | 其他四項漂移=${cmp.otherAxisDriftCount} (max=${cmp.maxOtherAxisDrift})`,
    );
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
    `總耗時：${totalDurationMs} ms | 請求：${fetchCalls}/${requestCap} | HTTP 狀態數：${metas.length} | 錯誤數：${errors.length} | 錯誤分類：${summarizeSafeErrors(errors)} | usage：prompt=${promptTokens}, completion=${completionTokens}`,
  );

  const failedRound = rounds.find(
    (r) =>
      r.provider !== "llm" ||
      r.dimsById.size !== candidates.length ||
      !r.withinBudget,
  );
  if (failedRound) {
    const reason = safeErrorCategory(
      failedRound.fallbackReason ??
        (failedRound.provider !== "llm"
          ? "fallback_to_rules"
          : failedRound.dimsById.size !== candidates.length
            ? "missing_dimensions"
            : "over_budget"),
    );
    errorLog(
      `[失敗] 輪次 ${failedRound.id} 未通過：provider=${failedRound.provider} reason=${reason}`,
    );
    return {
      exitCode: 1,
      candidateCount: candidates.length,
      fetchCalls,
      requestCap,
      totalDurationMs,
      errorCount: errors.length,
      rounds,
      comparisons,
      errorCategory: reason,
    };
  }

  const totalInversions = comparisons.reduce(
    (s, c) => s + c.activityInversionCount,
    0,
  );
  if (totalInversions > 0) {
    errorLog(`[失敗] 偵測到活動分數反升：共 ${totalInversions} 筆。`);
    return {
      exitCode: 1,
      candidateCount: candidates.length,
      fetchCalls,
      requestCap,
      totalDurationMs,
      errorCount: errors.length,
      rounds,
      comparisons,
      errorCategory: "activity_inversion",
    };
  }

  const totalOtherDrift = comparisons.reduce(
    (s, c) => s + c.otherAxisDriftCount,
    0,
  );
  if (totalOtherDrift > 0) {
    errorLog(`[失敗] 偵測到其他四項面向漂移：共 ${totalOtherDrift} 筆。`);
    return {
      exitCode: 1,
      candidateCount: candidates.length,
      fetchCalls,
      requestCap,
      totalDurationMs,
      errorCount: errors.length,
      rounds,
      comparisons,
      errorCategory: "non_target_drift",
    };
  }

  log("[成功] 4 輪均使用 llm，無活動反升、無其他四項漂移且皆在預算內。");
  return {
    exitCode: 0,
    candidateCount: candidates.length,
    fetchCalls,
    requestCap,
    totalDurationMs,
    errorCount: errors.length,
    rounds,
    comparisons,
  };
}

const isMain =
  typeof process.argv[1] === "string" &&
  path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);

if (isMain) {
  runIaiPlayCheck()
    .then((res) => {
      process.exitCode = res.exitCode;
    })
    .catch(() => {
      console.error("[失敗] 執行發生未預期錯誤（已隱藏細節以保護機密）。");
      process.exitCode = 1;
    });
}
