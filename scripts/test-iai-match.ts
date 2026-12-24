import path from "node:path";
import { fileURLToPath } from "node:url";
import type { Answers } from "../src/features/forms/fields";
import { rankPets, type Candidate } from "../src/lib/matching/engine";
import {
  IAI_MODEL,
  IaiProviderError,
  createIaiProvider,
  type IaiCallMeta,
  type IaiErrorCategory,
  type IaiErrorDetail,
} from "../src/server/ai/iai";
import { explainMatches } from "../src/server/ai/matching";

export interface SyntheticCandidate extends Candidate {
  ageMonths: number;
}

export const SYNTHETIC_ANSWERS: Answers = {
  hours: "1",
  work: "1",
  trips: "0",
  sleep: "0",
  exercise: "1",
  play: "1",
  out: "1",
  type: "1",
  area: "1",
  lift: "1",
  yard: "0",
  rent: "0",
  experience: "0",
  clean: "1",
  groom: "1",
  patience: "3",
  noise: "2",
  shed: "2",
  money: "2",
  careCheckup: "1",
  skill1: "1",
  independent: "0",
  quiet: "1",
  kids: "0",
  other: "0",
  allergy: "0",
  appearance: "0",
};

export const SYNTHETIC_CANDIDATES: SyntheticCandidate[] = [
  {
    id: "demo-cat-01",
    status: "AVAILABLE",
    species: "CAT",
    size: "S",
    breed: "米克斯",
    coatColors: '["橘色","白色"]',
    ageMonths: 28,
    energy: 2,
    independence: 4,
    noise: 1,
    friendliness: 4,
    grooming: 2,
    trainability: 3,
    specialNeeds: false,
  },
  {
    id: "demo-cat-02",
    status: "AVAILABLE",
    species: "CAT",
    size: "S",
    breed: "米克斯",
    coatColors: '["虎斑"]',
    ageMonths: 42,
    energy: 2,
    independence: 5,
    noise: 1,
    friendliness: 3,
    grooming: 2,
    trainability: 3,
    specialNeeds: false,
  },
  {
    id: "demo-cat-03",
    status: "AVAILABLE",
    species: "CAT",
    size: "M",
    breed: "長毛米克斯",
    coatColors: '["白色"]',
    ageMonths: 60,
    energy: 2,
    independence: 4,
    noise: 2,
    friendliness: 4,
    grooming: 5,
    trainability: 3,
    specialNeeds: false,
  },
  {
    id: "demo-cat-04",
    status: "AVAILABLE",
    species: "CAT",
    size: "S",
    breed: "三花",
    coatColors: '["黑色","橘色","白色"]',
    ageMonths: 14,
    energy: 4,
    independence: 3,
    noise: 2,
    friendliness: 4,
    grooming: 2,
    trainability: 3,
    specialNeeds: false,
  },
  {
    id: "demo-cat-05",
    status: "AVAILABLE",
    species: "CAT",
    size: "S",
    breed: "米克斯",
    coatColors: '["灰色"]',
    ageMonths: 96,
    energy: 1,
    independence: 4,
    noise: 1,
    friendliness: 4,
    grooming: 2,
    trainability: 2,
    specialNeeds: true,
  },
  {
    id: "demo-dog-01",
    status: "AVAILABLE",
    species: "DOG",
    size: "S",
    breed: "米克斯",
    coatColors: '["黃色"]',
    ageMonths: 36,
    energy: 3,
    independence: 3,
    noise: 2,
    friendliness: 5,
    grooming: 2,
    trainability: 4,
    specialNeeds: false,
  },
  {
    id: "demo-dog-02",
    status: "AVAILABLE",
    species: "DOG",
    size: "M",
    breed: "米克斯",
    coatColors: '["黑色"]',
    ageMonths: 24,
    energy: 3,
    independence: 3,
    noise: 3,
    friendliness: 4,
    grooming: 2,
    trainability: 4,
    specialNeeds: false,
  },
  {
    id: "demo-dog-03",
    status: "AVAILABLE",
    species: "DOG",
    size: "M",
    breed: "柴犬",
    coatColors: '["赤色"]',
    ageMonths: 48,
    energy: 3,
    independence: 4,
    noise: 3,
    friendliness: 3,
    grooming: 4,
    trainability: 2,
    specialNeeds: false,
  },
  {
    id: "demo-dog-04",
    status: "AVAILABLE",
    species: "DOG",
    size: "L",
    breed: "米克斯",
    coatColors: '["棕色","白色"]',
    ageMonths: 18,
    energy: 5,
    independence: 2,
    noise: 4,
    friendliness: 5,
    grooming: 3,
    trainability: 3,
    specialNeeds: false,
  },
  {
    id: "demo-dog-05",
    status: "AVAILABLE",
    species: "DOG",
    size: "S",
    breed: "貴賓混種",
    coatColors: '["杏色"]',
    ageMonths: 88,
    energy: 2,
    independence: 3,
    noise: 2,
    friendliness: 5,
    grooming: 4,
    trainability: 4,
    specialNeeds: true,
  },
];

export type LiveErrorCategory =
  | IaiErrorCategory
  | "validation_failed"
  | "missing_flag"
  | "missing_key";

export interface LiveCheckOptions {
  args?: readonly string[];
  env?: Readonly<Record<string, string | undefined>>;
  fetchImpl?: typeof fetch;
  log?: (line: string) => void;
  errorLog?: (line: string) => void;
}

export interface LiveCheckResult {
  exitCode: number;
  fetchCalls: number;
  provider: string;
  errorCategory?: LiveErrorCategory;
  meta?: IaiCallMeta;
}

export async function runIaiLiveCheck(
  options: LiveCheckOptions = {},
): Promise<LiveCheckResult> {
  const args = options.args ?? process.argv.slice(2);
  const env = options.env ?? process.env;
  const log = options.log ?? ((line: string) => console.log(line));
  const errorLog = options.errorLog ?? ((line: string) => console.error(line));

  if (!args.includes("--live")) {
    errorLog(
      "[拒絕呼叫] 請明確加上 --live 參數以執行單次合成實測，未發出任何網路請求。",
    );
    return {
      exitCode: 1,
      fetchCalls: 0,
      provider: "none",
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
      fetchCalls: 0,
      provider: "none",
      errorCategory: "missing_key",
    };
  }

  const baseFetch = options.fetchImpl ?? globalThis.fetch;
  let fetchCalls = 0;
  const state: {
    lastMeta?: IaiCallMeta;
    lastErrorCategory?: IaiErrorCategory;
    lastErrorDetail?: IaiErrorDetail;
  } = {};

  const singleFetch: typeof fetch = async (input, init) => {
    if (fetchCalls >= 1) {
      throw new IaiProviderError("network", false, 0);
    }
    fetchCalls += 1;
    return baseFetch(input, init);
  };

  const ranked = rankPets(
    SYNTHETIC_ANSWERS,
    SYNTHETIC_CANDIDATES,
    {},
    "zh-TW",
  );
  const profiles = SYNTHETIC_CANDIDATES.map((p) => ({
    id: p.id,
    species: p.species,
    size: p.size,
    ageMonths: p.ageMonths,
    breed: p.breed,
    energy: p.energy,
    independence: p.independence,
    noise: p.noise,
    friendliness: p.friendliness,
    grooming: p.grooming,
    trainability: p.trainability,
    specialNeeds: p.specialNeeds,
  }));

  const provider = createIaiProvider({
    apiKey,
    fetchImpl: singleFetch,
    onMeta: (meta) => {
      state.lastMeta = meta;
    },
    onError: (category, detail) => {
      state.lastErrorCategory = category;
      state.lastErrorDetail = detail;
    },
  });

  const result = await explainMatches(
    SYNTHETIC_ANSWERS,
    ranked,
    "zh-TW",
    provider,
    profiles,
    { maxAttempts: 1 },
  );

  const { lastMeta, lastErrorCategory, lastErrorDetail } = state;
  const durationMs = lastMeta?.durationMs ?? lastErrorDetail?.durationMs;
  const status = lastMeta?.status ?? lastErrorDetail?.status;
  const usageText = lastMeta?.usage
    ? `prompt_tokens=${lastMeta.usage.promptTokens ?? "未提供"}, completion_tokens=${lastMeta.usage.completionTokens ?? "未提供"}, total_tokens=${lastMeta.usage.totalTokens ?? "未提供"}`
    : "未提供";
  const costText =
    lastMeta?.responseCost !== undefined
      ? String(lastMeta.responseCost)
      : "未提供（不推論點數）";

  log(`模型：${IAI_MODEL}`);
  log(`候選數：${profiles.length}（固定合成資料，不連資料庫）`);
  log(`fetch 次數：${fetchCalls}`);
  log(`HTTP 狀態：${status !== undefined ? status : "無"}`);
  log(`耗時：${durationMs !== undefined ? `${durationMs} ms` : "無"}`);
  log(`usage：${usageText}`);
  log(`x-litellm-response-cost：${costText}`);

  if (result.provider !== "llm") {
    const category: LiveErrorCategory =
      lastErrorCategory ?? "validation_failed";
    errorLog(
      `[失敗] 未通過驗證，已 fallback 至 ${result.provider}。安全錯誤分類：${category}`,
    );
    return {
      exitCode: 1,
      fetchCalls,
      provider: result.provider,
      errorCategory: category,
      meta: lastMeta,
    };
  }

  log(`[成功] provider=${result.provider} model=${IAI_MODEL}`);
  log(`整體建議：${result.overallSummary}`);
  log(`物種建議：${result.speciesAdvice}`);
  log("通過驗證的推薦分數與分析：");
  for (const item of result.rankings) {
    log(
      `- ${item.petId} | fitScore=${item.fitScore} | hard=${item.hard ? "是" : "否"}`,
    );
    log(`  reasons：${item.reasons.join("；")}`);
    if (item.cautions.length) {
      log(`  cautions：${item.cautions.join("；")}`);
    }
    log(`  firstWeekTips：${item.firstWeekTips.join("；")}`);
  }

  return {
    exitCode: 0,
    fetchCalls,
    provider: result.provider,
    meta: lastMeta,
  };
}

const isMain =
  typeof process.argv[1] === "string" &&
  path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);

if (isMain) {
  runIaiLiveCheck()
    .then((res) => {
      process.exitCode = res.exitCode;
    })
    .catch(() => {
      console.error("[失敗] 執行發生未預期錯誤（已隱藏細節以保護機密）。");
      process.exitCode = 1;
    });
}
