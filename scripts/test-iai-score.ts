import path from "node:path";
import { fileURLToPath } from "node:url";
import { rankPets } from "../src/lib/matching/engine";
import { selectMatchBatch } from "../src/lib/matching/rotation";
import {
  IAI_MODEL,
  IaiProviderError,
  type IaiCallMeta,
  type IaiErrorCategory,
} from "../src/server/ai/iai";
import {
  DEFAULT_MAX_CONCURRENCY,
  DEFAULT_OVERALL_TIMEOUT_MS,
  SCORE_BATCH_SIZE,
  buildSingleAxisBatchPlan,
  createIaiScoreProvider,
  scoreCandidatesWithAi,
} from "../src/server/ai/match-scoring";
import {
  SYNTHETIC_ANSWERS,
  SYNTHETIC_CANDIDATES,
  type SyntheticCandidate,
} from "./test-iai-match";

export const FULL_SYNTHETIC_COUNT = 216;

const SAFE_ERROR_CATEGORIES = new Set<string>([
  "missing_flag",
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
  "validation_failed",
]);

function safeErrorCategory(raw?: string): string {
  if (raw && SAFE_ERROR_CATEGORIES.has(raw)) return raw;
  return "unknown_error";
}

export function buildSyntheticCandidates(count: number): SyntheticCandidate[] {
  const sizes = ["S", "M", "L"] as const;
  const catBreeds = ["米克斯", "虎斑", "三花", "長毛米克斯"] as const;
  const dogBreeds = ["米克斯", "柴犬", "貴賓混種", "牧羊犬混種"] as const;
  const colors = ['["橘色"]', '["黑色"]', '["白色","灰色"]', '["黃色"]'] as const;
  return Array.from({ length: count }, (_, idx) => {
    const isCat = idx % 2 === 0;
    const breeds = isCat ? catBreeds : dogBreeds;
    return {
      id: `syn-${isCat ? "cat" : "dog"}-${String(idx + 1).padStart(3, "0")}`,
      status: "AVAILABLE",
      species: isCat ? "CAT" : "DOG",
      size: sizes[idx % sizes.length],
      breed: breeds[idx % breeds.length],
      coatColors: colors[idx % colors.length],
      ageMonths: 6 + ((idx * 7) % 120),
      energy: (idx % 5) + 1,
      independence: ((idx + 1) % 5) + 1,
      noise: ((idx + 2) % 5) + 1,
      friendliness: ((idx + 3) % 5) + 1,
      grooming: ((idx + 4) % 5) + 1,
      trainability: ((idx * 2) % 5) + 1,
      specialNeeds: idx % 11 === 0,
    };
  });
}

export interface LiveScoreOptions {
  args?: readonly string[];
  env?: Readonly<Record<string, string | undefined>>;
  fetchImpl?: typeof fetch;
  log?: (line: string) => void;
  errorLog?: (line: string) => void;
  overallTimeoutMs?: number;
}

export interface LiveScoreResult {
  exitCode: number;
  mode: "full" | "small";
  candidateCount: number;
  fetchCalls: number;
  requestCap: number;
  httpSuccessCount: number;
  errorCount: number;
  provider: "llm" | "rules" | "none";
  batchCount: number;
  cacheHit: boolean;
  rawTop5?: Array<{ petId: string; fitScore: number; hard: boolean }>;
  top5: Array<{ petId: string; fitScore: number; hard: boolean }>;
  diversityComparisonCount?: number;
  errorCategory?: string;
}

export async function runIaiScoreLiveCheck(
  options: LiveScoreOptions = {},
): Promise<LiveScoreResult> {
  const args = options.args ?? process.argv.slice(2);
  const env = options.env ?? process.env;
  const log = options.log ?? ((line: string) => console.log(line));
  const errorLog = options.errorLog ?? ((line: string) => console.error(line));
  const isFull = args.includes("--full");
  const mode: "full" | "small" = isFull ? "full" : "small";
  const candidates = isFull
    ? buildSyntheticCandidates(FULL_SYNTHETIC_COUNT)
    : SYNTHETIC_CANDIDATES;
  const batchSize = isFull ? SCORE_BATCH_SIZE : 5;
  const candidateInputs = candidates.map((p) => ({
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
    childFit: null,
    petFit: null,
  }));
  const expectedBatches = buildSingleAxisBatchPlan({
    answers: SYNTHETIC_ANSWERS,
    petIds: candidates.map((p) => p.id),
    candidates: candidateInputs,
    batchSize,
  }).totalBatches;
  const requestCap = expectedBatches * 2; // allows at most 1 retry per single-axis batch
  const maxConcurrency = DEFAULT_MAX_CONCURRENCY;
  const overallTimeoutMs =
    options.overallTimeoutMs ?? DEFAULT_OVERALL_TIMEOUT_MS;

  if (!args.includes("--live")) {
    errorLog(
      "[拒絕呼叫] 請明確加上 --live 參數以執行合成批次評分測試，未發出任何網路請求。",
    );
    return {
      exitCode: 1,
      mode,
      candidateCount: candidates.length,
      fetchCalls: 0,
      requestCap,
      httpSuccessCount: 0,
      errorCount: 0,
      provider: "none",
      batchCount: 0,
      cacheHit: false,
      top5: [],
      errorCategory: "missing_flag",
    };
  }

  const apiKey = env.IAI_API_KEY?.trim();
  if (!apiKey) {
    errorLog(
      "[拒絕呼叫] 缺少非空的 IAI_API_KEY 環境變數，未發出任何網路請求。",
    );
    return {
      exitCode: 1,
      mode,
      candidateCount: candidates.length,
      fetchCalls: 0,
      requestCap,
      httpSuccessCount: 0,
      errorCount: 0,
      provider: "none",
      batchCount: 0,
      cacheHit: false,
      top5: [],
      errorCategory: "missing_key",
    };
  }

  const baseFetch = options.fetchImpl ?? globalThis.fetch;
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

  const baseRanked = rankPets(SYNTHETIC_ANSWERS, candidates, {}, "zh-TW");
  const provider = createIaiScoreProvider({
    apiKey,
    fetchImpl: guardedFetch,
    timeoutMs: overallTimeoutMs,
    onMeta: (meta) => metas.push(meta),
    onError: (category) => errors.push(category),
  });

  const startedAt = Date.now();
  const result = await scoreCandidatesWithAi({
    answers: SYNTHETIC_ANSWERS,
    baseRanked,
    candidates: candidateInputs,
    provider,
    model: IAI_MODEL,
    options: {
      batchSize,
      maxConcurrency,
      overallTimeoutMs,
      useCache: false,
    },
  });
  const totalDurationMs = Date.now() - startedAt;

  const httpSuccessCount = metas.filter(
    (m) => m.status >= 200 && m.status < 300,
  ).length;
  const promptTokens = metas.reduce(
    (sum, m) => sum + (m.usage?.promptTokens ?? 0),
    0,
  );
  const completionTokens = metas.reduce(
    (sum, m) => sum + (m.usage?.completionTokens ?? 0),
    0,
  );
  const totalTokens = metas.reduce(
    (sum, m) => sum + (m.usage?.totalTokens ?? 0),
    0,
  );
  const usageReportedCount = metas.filter((m) => m.usage !== undefined).length;
  const costReportedCount = metas.filter(
    (m) => m.responseCost !== undefined,
  ).length;
  const hasCost = costReportedCount > 0;
  const totalCost = metas.reduce((sum, m) => sum + (m.responseCost ?? 0), 0);
  const scores = result.rankings.map((item) => item.fitScore);
  const minScore = scores.length > 0 ? Math.min(...scores) : 0;
  const maxScore = scores.length > 0 ? Math.max(...scores) : 0;
  const avgScore =
    scores.length > 0
      ? (scores.reduce((sum, s) => sum + s, 0) / scores.length).toFixed(1)
      : "0.0";
  const uniqueScoreCount = new Set(scores).size;
  const buckets = {
    "80-100": scores.filter((s) => s >= 80).length,
    "60-79": scores.filter((s) => s >= 60 && s <= 79).length,
    "46-59": scores.filter((s) => s >= 46 && s <= 59).length,
    "20-45": scores.filter((s) => s >= 20 && s <= 45).length,
    "0-19": scores.filter((s) => s < 20).length,
  };
  const coveragePct = (count: number, total: number) =>
    total > 0 ? `${Math.round((count / total) * 100)}%` : "0%";
  const rawTop5 = result.rankings.slice(0, 5).map((item) => ({
    petId: item.petId,
    fitScore: item.fitScore,
    hard: item.hard,
  }));
  const batchCandidates = result.dimensionsById
    ? result.rankings.map((item) => {
        const dims = result.dimensionsById?.get(item.petId);
        return dims ? { ...item, dimensionSignature: dims.join(",") } : item;
      })
    : result.rankings;
  const batch = selectMatchBatch(batchCandidates, { limit: 5 });
  const diversityComparisonCount = batch.rotation.diversityComparisonCount ?? 0;
  const top5 = batch.selected.map((item) => ({
    petId: item.petId,
    fitScore: item.fitScore,
    hard: item.hard,
  }));

  log(`模型：${IAI_MODEL}`);
  log(
    `模式：${mode}（合成候選數：${candidates.length}，不連資料庫、不含個資）`,
  );
  log(
    `批量設定：batchSize=${batchSize}, maxConcurrency=${maxConcurrency}, timeoutMs=${overallTimeoutMs}`,
  );
  log(`批次數：${result.batchCount}`);
  log(`fetch 次數：${fetchCalls}/${requestCap}`);
  log(`HTTP 2xx 成功數：${httpSuccessCount}，錯誤分類數：${errors.length}`);
  log(`總耗時：${totalDurationMs} ms`);
  log(`HTTP 狀態：${metas.map((m) => m.status).join(",") || "無"}`);
  log(
    `usage：prompt_tokens=${promptTokens}, completion_tokens=${completionTokens}, total_tokens=${totalTokens}`,
  );
  log(
    `usage 回報覆蓋率：${usageReportedCount}/${metas.length} (${coveragePct(usageReportedCount, metas.length)})`,
  );
  log(
    `x-litellm-response-cost：${hasCost ? totalCost : "未提供（不推論點數）"}`,
  );
  log(
    `cost 回報覆蓋率：${costReportedCount}/${metas.length} (${coveragePct(costReportedCount, metas.length)})`,
  );
  log(
    `分數分布：min=${minScore}, max=${maxScore}, avg=${avgScore}, unique=${uniqueScoreCount} | 80-100:${buckets["80-100"]} 60-79:${buckets["60-79"]} 46-59:${buckets["46-59"]} 20-45:${buckets["20-45"]} 0-19:${buckets["0-19"]}`,
  );

  if (result.provider !== "llm") {
    const category = safeErrorCategory(
      result.fallbackReason ?? errors[0] ?? "validation_failed",
    );
    errorLog(`[失敗] 已回退規則評分，分類：${category}`);
    log("回退規則評分前五名：");
    for (const item of top5) {
      log(
        `- ${item.petId} | fitScore=${item.fitScore} | hard=${item.hard ? "是" : "否"}`,
      );
    }
    return {
      exitCode: 1,
      mode,
      candidateCount: candidates.length,
      fetchCalls,
      requestCap,
      httpSuccessCount,
      errorCount: errors.length,
      provider: result.provider,
      batchCount: result.batchCount,
      cacheHit: result.cacheHit,
      top5,
      errorCategory: category,
    };
  }

  log(`[成功] scoringProvider=${result.provider} model=${result.model}`);
  log("原始前五：");
  for (const item of rawTop5) {
    log(
      `- [原] ${item.petId} | fitScore=${item.fitScore} | hard=${item.hard ? "是" : "否"}`,
    );
  }
  log(`排名前五（diversityComparisonCount=${diversityComparisonCount}）：`);
  for (const item of top5) {
    log(
      `- ${item.petId} | fitScore=${item.fitScore} | hard=${item.hard ? "是" : "否"}`,
    );
  }

  return {
    exitCode: 0,
    mode,
    candidateCount: candidates.length,
    fetchCalls,
    requestCap,
    httpSuccessCount,
    errorCount: errors.length,
    provider: result.provider,
    batchCount: result.batchCount,
    cacheHit: result.cacheHit,
    rawTop5,
    top5,
    diversityComparisonCount,
  };
}

const isMain =
  typeof process.argv[1] === "string" &&
  path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);

if (isMain) {
  runIaiScoreLiveCheck()
    .then((res) => {
      process.exitCode = res.exitCode;
    })
    .catch(() => {
      console.error("[失敗] 執行發生未預期錯誤（已隱藏細節以保護機密）。");
      process.exitCode = 1;
    });
}
