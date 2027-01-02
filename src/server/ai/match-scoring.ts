import { createHash } from "node:crypto";
import { z } from "zod";
import type { Answers } from "@/features/forms/fields";
import type { rankPets } from "@/lib/matching/engine";
import {
  DIMENSION_IDS,
  HARD_CONFLICT_CAP,
  isValidDimensionScores,
  sumDimensionScores,
  type DimensionId,
  type DimensionScores,
} from "@/lib/matching/dimensions";
import {
  buildPetAxisRubrics,
  buildSingleAxisSystemPrompt,
  buildSingleAxisUserContent,
  computeAxisRubricItemKey,
  validateSingleAxisBatchChoices,
  type SelectedAxisChoice,
  type SelectedAxisChoices,
  type SingleAxisRubricItem,
} from "@/lib/matching/axis-rubric";
import { lifestyleGroups } from "@/features/forms/lifestyle";
import {
  IAI_ENDPOINT,
  IAI_MODEL,
  IaiProviderError,
  parseJsonWithFence,
  type IaiCallMeta,
  type IaiErrorCategory,
  type IaiErrorDetail,
  type IaiUsage,
} from "./iai";
import { semanticAnswers } from "./matching";

type Ranked = ReturnType<typeof rankPets>;

export const SCORE_BATCH_SIZE = 6;
export const DEFAULT_MAX_CONCURRENCY = 3;
export const DEFAULT_OVERALL_TIMEOUT_MS = 25_000;
export const PRODUCTION_SCORE_TIMEOUT_MS = 40_000;
export const PRODUCTION_SCORE_CONCURRENCY = 4;
export const PRODUCTION_SCORE_OPTIONS = {
  batchSize: SCORE_BATCH_SIZE,
  maxConcurrency: PRODUCTION_SCORE_CONCURRENCY,
  overallTimeoutMs: PRODUCTION_SCORE_TIMEOUT_MS,
} as const;
export const DEFAULT_CACHE_TTL_MS = 5 * 60_000;
export const DEFAULT_MAX_CACHE_ENTRIES = 64;
const MAX_SCORE_ANSWER_KEYS = 32;
const MAX_SCORE_ANSWER_VALUE_LEN = 80;
const MIN_RETRY_REMAINING_MS = 500;

const ALLOWED_SCORE_ANSWER_KEYS = new Set<string>(
  lifestyleGroups.flatMap((g) => g.fields.map((f) => f.key)),
);

export const matchScorePrompt = [
  "你是動物認養媒合專家。請依匿名問卷條件，對每隻匿名候選毛孩分別給予五個面向的整數評分（每項0至20，總分由伺服器加總）。",
  "固定五個面向順序如下：",
  "1.作息與獨處：對應hours、work、trips、sleep、independent與毛孩獨立度（1黏人至5獨立）。在家越短且毛孩越黏人扣越多，常外宿無後援酌扣。未知維持中性，勿推斷。",
  "2.活動與空間：對應play、exercise、out、area、type、lift、yard、rent與毛孩活力、體型（S/M/L）、年齡段。活力超過陪玩時間或大型配小空間/無電梯扣越多。未知維持中性，勿推斷。",
  "3.聲量與環境：對應noise（噪音容忍度，越高越能接受叫聲）、quiet（偏好安靜）、sleep與毛孩聲量（1最安靜至5最常發聲）。方向不可顛倒：低聲量配偏好安靜為佳，高聲量配低容忍度扣分，高容忍度配低聲量不扣分。未知維持中性，勿推斷。",
  "4.整理與照護：對應groom、clean、shed、allergy、money、patience、experience、careCheckup、skill1、skill2與毛孩梳理需求、訓練、特殊需求。重度過敏遇高梳理需求大幅扣分，特殊需求缺支持或預算酌扣，勿假設低梳理即低敏。未知維持中性，勿推斷。",
  "5.家庭相處：對應kids、other、skill5與毛孩親人、兒童相容/不相容/未知、寵物相容/不相容/未知。有幼兒遇兒童不相容或有其他動物遇寵物不相容明顯扣分；未知不得視為不相容亦不得推斷為相容，維持中性。",
  "評估標準：18至20高度契合，14至17整體可行略有差異，10至13明顯需協調，0至9嚴重衝突。請依每隻毛孩實際特徵差異逐項獨立評分，避免整批同分。若標記硬衝突，仍依各面向如實給分，伺服器會另行套用45分上限。",
  "只回傳純JSON物件，key為候選編號（字串），value為固定長度5的整數陣列（每項0至20），不得輸出總分、說明或其他key。",
].join("\n");

export function buildBatchScoreSystemPrompt(
  expectedLength: number,
  retryNote?: string,
): string {
  void expectedLength;
  return retryNote ? `${matchScorePrompt}\n${retryNote}` : matchScorePrompt;
}

function speciesLabelZh(sp: "C" | "D" | "O"): string {
  if (sp === "C") return "貓";
  if (sp === "D") return "狗";
  return "其他";
}

function fitLabelZh(val: -1 | 0 | 1, kind: "child" | "pet"): string {
  const prefix = kind === "child" ? "兒童" : "寵物";
  if (val === 1) return `${prefix}相容`;
  if (val === 0) return `${prefix}不相容`;
  return `${prefix}未知`;
}

export function formatCompactPetLine(pet: CompactScorePet): string {
  const ageStage =
    pet.am < 12
      ? "幼年"
      : pet.am < 36
        ? "青年"
        : pet.am < 84
          ? "成年"
          : "熟齡";
  const parts = [
    String(pet.i),
    speciesLabelZh(pet.sp),
    ageStage,
    pet.sz,
    `活力${pet.en}`,
    `獨立${pet.in}`,
    `聲量${pet.no}`,
    `親人${pet.fr}`,
    `梳理需求${pet.gr}`,
    `訓練${pet.tr}`,
  ];
  if (pet.sn === 1) parts.push("特殊需求");
  parts.push(fitLabelZh(pet.cf, "child"));
  parts.push(fitLabelZh(pet.pf, "pet"));
  if (pet.h === 1) parts.push("硬衝突");
  return parts.join(" ");
}

export function buildBatchScoreUserContent(
  anonAnswers: Readonly<Record<string, string>>,
  pets: readonly CompactScorePet[],
): string {
  const lines = pets.map((pet) => formatCompactPetLine(pet));
  const count = pets.length;
  const footer =
    count > 0
      ? `請逐隻給五項0至20整數分數陣列，輸出從0到${count - 1}完整${count}項。`
      : "請逐隻給五項0至20整數分數陣列。";
  return [JSON.stringify(anonAnswers), ...lines, footer].join("\n");
}

export function buildAnonymousScoreAnswers(
  answers: Answers,
): Record<string, string> {
  const rawSemantic = semanticAnswers(answers, "en");
  const out: Record<string, string> = {};
  let count = 0;
  for (const key of Object.keys(rawSemantic)) {
    if (count >= MAX_SCORE_ANSWER_KEYS) break;
    if (!ALLOWED_SCORE_ANSWER_KEYS.has(key)) continue;
    const meaning = rawSemantic[key]?.meaning?.trim();
    if (!meaning) continue;
    out[key] = meaning.slice(0, MAX_SCORE_ANSWER_VALUE_LEN);
    count += 1;
  }
  return out;
}

export interface ScoreCandidateInput {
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
  childFit?: boolean | null;
  petFit?: boolean | null;
}

export interface CompactScorePet {
  i: number;
  sp: "C" | "D" | "O";
  sz: string;
  am: number;
  en: number;
  in: number;
  no: number;
  fr: number;
  gr: number;
  tr: number;
  sn: 0 | 1;
  cf: -1 | 0 | 1;
  pf: -1 | 0 | 1;
  h: 0 | 1;
}

export interface AiScoreCallOptions {
  timeoutMs?: number;
  signal?: AbortSignal;
  expectedLength?: number;
  retryNote?: string;
  systemPrompt?: string;
}

export interface AiScoreProvider {
  mode?: "axis-rubric" | "legacy";
  score: (
    payload: string,
    options?: AiScoreCallOptions,
  ) => Promise<unknown>;
}

export interface ScoreBatchOptions {
  batchSize?: number;
  maxConcurrency?: number;
  overallTimeoutMs?: number;
  cacheTtlMs?: number;
  maxCacheEntries?: number;
  useCache?: boolean;
  strictRubric?: boolean;
  now?: () => number;
}

export interface AiScoringResult {
  provider: "llm" | "rules";
  model: string | null;
  rankings: Ranked;
  dimensionsById?: Map<string, DimensionScores> | null;
  axisChoicesById?: Map<string, SelectedAxisChoices> | null;
  fallbackReason?: string;
  cacheHit: boolean;
  batchCount: number;
}

const scoreResponseSchema = z
  .object({
    scores: z.array(
      z
        .object({
          i: z.number().int(),
          s: z.number().int().min(0).max(100),
        })
        .strict(),
    ),
  })
  .strict();

function toBoolTri(v: boolean | null | undefined): -1 | 0 | 1 {
  if (v === true) return 1;
  if (v === false) return 0;
  return -1;
}

export function toCompactAnonymousPet(
  pet: ScoreCandidateInput,
  index: number,
  hard: boolean,
): CompactScorePet {
  return {
    i: index,
    sp: pet.species === "CAT" ? "C" : pet.species === "DOG" ? "D" : "O",
    sz: pet.size,
    am: Math.max(0, Math.min(600, Math.trunc(pet.ageMonths || 0))),
    en: pet.energy,
    in: pet.independence,
    no: pet.noise,
    fr: pet.friendliness,
    gr: pet.grooming,
    tr: pet.trainability,
    sn: pet.specialNeeds ? 1 : 0,
    cf: toBoolTri(pet.childFit),
    pf: toBoolTri(pet.petFit),
    h: hard ? 1 : 0,
  };
}

function parseNonNegativeFiniteNumber(value: unknown): number | undefined {
  if (typeof value === "number" && Number.isFinite(value) && value >= 0) {
    return value;
  }
  return undefined;
}

function parseUsage(body: unknown): IaiUsage | undefined {
  if (!body || typeof body !== "object") return undefined;
  const usage = (body as { usage?: unknown }).usage;
  if (!usage || typeof usage !== "object") return undefined;
  const rec = usage as Record<string, unknown>;
  const promptTokens = parseNonNegativeFiniteNumber(rec.prompt_tokens);
  const completionTokens = parseNonNegativeFiniteNumber(rec.completion_tokens);
  const totalTokens = parseNonNegativeFiniteNumber(rec.total_tokens);
  if (
    promptTokens === undefined &&
    completionTokens === undefined &&
    totalTokens === undefined
  ) {
    return undefined;
  }
  return {
    ...(promptTokens !== undefined ? { promptTokens } : {}),
    ...(completionTokens !== undefined ? { completionTokens } : {}),
    ...(totalTokens !== undefined ? { totalTokens } : {}),
  };
}

function parseResponseCost(headers?: Headers): number | undefined {
  const raw = headers?.get("x-litellm-response-cost");
  if (!raw || !raw.trim()) return undefined;
  const num = Number(raw.trim());
  if (!Number.isFinite(num) || num < 0) return undefined;
  return num;
}

function classifyHttpStatus(status: number): IaiErrorCategory {
  if (status === 401 || status === 403) return "http_auth";
  if (status === 402 || status === 429) return "http_quota";
  if (status >= 500) return "http_server";
  return "http_client";
}

function isTimeoutError(err: unknown): boolean {
  if (!err || typeof err !== "object") return false;
  const name = (err as { name?: unknown }).name;
  return name === "TimeoutError" || name === "AbortError";
}

function combineSignals(
  timeoutMs: number,
  external?: AbortSignal,
): AbortSignal {
  const timeoutSignal = AbortSignal.timeout(Math.max(1, timeoutMs));
  if (!external) return timeoutSignal;
  if (typeof AbortSignal.any === "function") {
    return AbortSignal.any([timeoutSignal, external]);
  }
  return timeoutSignal;
}

function inferExpectedLength(
  payload: string,
  explicit?: number,
): number {
  if (
    typeof explicit === "number" &&
    Number.isInteger(explicit) &&
    explicit > 0
  ) {
    return explicit;
  }
  try {
    const parsed = JSON.parse(payload) as { pets?: unknown };
    if (Array.isArray(parsed?.pets) && parsed.pets.length > 0) {
      return parsed.pets.length;
    }
  } catch {
    const singleAxisMatch = /請輸出key為"0"到"\d+"共(\d+)項/.exec(payload);
    if (singleAxisMatch) {
      const n = Number(singleAxisMatch[1]);
      if (Number.isInteger(n) && n > 0) return n;
    }
    const matched = /輸出從0到\d+完整(\d+)項/.exec(payload);
    if (matched) {
      const n = Number(matched[1]);
      if (Number.isInteger(n) && n > 0) return n;
    }
  }
  return 0;
}

export function createIaiScoreProvider(options: {
  apiKey: string;
  fetchImpl?: typeof fetch;
  timeoutMs?: number;
  onMeta?: (meta: IaiCallMeta) => void;
  onError?: (category: IaiErrorCategory, detail: IaiErrorDetail) => void;
}): AiScoreProvider {
  const apiKey = options.apiKey.trim();
  const fetchImpl = options.fetchImpl ?? globalThis.fetch;
  const defaultTimeoutMs = options.timeoutMs ?? DEFAULT_OVERALL_TIMEOUT_MS;
  const { onMeta, onError } = options;

  const fail = (
    category: IaiErrorCategory,
    retryable: boolean,
    durationMs: number,
    status?: number,
  ): never => {
    const err = new IaiProviderError(category, retryable, durationMs, status);
    onError?.(category, { status, durationMs });
    throw err;
  };

  return {
    mode: "axis-rubric",
    async score(payload, callOptions) {
      const startedAt = Date.now();
      const timeoutMs = Math.max(
        1,
        callOptions?.timeoutMs ?? defaultTimeoutMs,
      );
      const expectedLength = inferExpectedLength(
        payload,
        callOptions?.expectedLength,
      );
      const systemPrompt =
        callOptions?.systemPrompt ??
        buildBatchScoreSystemPrompt(expectedLength, callOptions?.retryNote);
      let response: Response;
      try {
        response = await fetchImpl(IAI_ENDPOINT, {
          method: "POST",
          redirect: "manual",
          signal: combineSignals(timeoutMs, callOptions?.signal),
          headers: {
            "Content-Type": "application/json",
            Authorization: `Bearer ${apiKey}`,
          },
          body: JSON.stringify({
            model: IAI_MODEL,
            messages: [
              { role: "system", content: systemPrompt },
              { role: "user", content: payload },
            ],
            temperature: 0,
            max_tokens: 1200,
            chat_template_kwargs: { enable_thinking: false },
            response_format: { type: "json_object" },
          }),
        });
      } catch (err) {
        const durationMs = Date.now() - startedAt;
        if (isTimeoutError(err)) {
          return fail("timeout", false, durationMs);
        }
        return fail("network", false, durationMs);
      }

      const responseCost = parseResponseCost(response.headers);

      if (
        response.type === "opaqueredirect" ||
        (response.status >= 300 && response.status < 400)
      ) {
        const durationMs = Date.now() - startedAt;
        const status = response.status || undefined;
        if (status !== undefined) {
          onMeta?.({ status, durationMs, responseCost });
        }
        return fail("redirect", false, durationMs, status);
      }

      if (!response.ok) {
        const durationMs = Date.now() - startedAt;
        onMeta?.({ status: response.status, durationMs, responseCost });
        return fail(
          classifyHttpStatus(response.status),
          false,
          durationMs,
          response.status,
        );
      }

      let body: unknown;
      try {
        body = await response.json();
      } catch {
        const durationMs = Date.now() - startedAt;
        onMeta?.({ status: response.status, durationMs, responseCost });
        return fail("invalid_response", false, durationMs, response.status);
      }

      const durationMs = Date.now() - startedAt;
      const usage = parseUsage(body);
      onMeta?.({ status: response.status, durationMs, usage, responseCost });

      const content =
        body &&
        typeof body === "object" &&
        Array.isArray((body as { choices?: unknown }).choices)
          ? (
              (body as { choices: Array<{ message?: { content?: unknown } }> })
                .choices[0]?.message?.content
            )
          : undefined;

      if (typeof content !== "string") {
        return fail("invalid_response", false, durationMs, response.status);
      }

      try {
        return parseJsonWithFence(content);
      } catch {
        return fail("invalid_json", true, durationMs, response.status);
      }
    },
  };
}

export interface ParsedBatchScores {
  totals: Map<number, number>;
  dimensions: Map<number, DimensionScores> | null;
}

function parseDimensionScoreMap(
  record: Record<string, unknown>,
  expectedLength: number,
): ParsedBatchScores | null {
  const keys = Object.keys(record);
  if (keys.length !== expectedLength) return null;
  const totals = new Map<number, number>();
  const dimensions = new Map<number, DimensionScores>();
  for (let i = 0; i < expectedLength; i++) {
    const k = String(i);
    if (!Object.hasOwn(record, k)) return null;
    const value = record[k];
    if (!isValidDimensionScores(value)) return null;
    const dims: DimensionScores = [
      value[0],
      value[1],
      value[2],
      value[3],
      value[4],
    ];
    dimensions.set(i, dims);
    totals.set(i, sumDimensionScores(dims));
  }
  return { totals, dimensions };
}

function parseDirectScoreMap(
  record: Record<string, unknown>,
  expectedLength: number,
): Map<number, number> | null {
  const keys = Object.keys(record);
  if (keys.length !== expectedLength) return null;
  const map = new Map<number, number>();
  for (let i = 0; i < expectedLength; i++) {
    const k = String(i);
    if (!Object.hasOwn(record, k)) return null;
    const value = record[k];
    if (
      typeof value !== "number" ||
      !Number.isInteger(value) ||
      value < 0 ||
      value > 100
    ) {
      return null;
    }
    map.set(i, value);
  }
  return map;
}

export function validateBatchScoreEntries(
  raw: unknown,
  expectedLength: number,
): ParsedBatchScores | null {
  if (!Number.isInteger(expectedLength) || expectedLength <= 0) return null;
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return null;
  const topRecord = raw as Record<string, unknown>;
  const topKeys = Object.keys(topRecord);
  let parsed: ParsedBatchScores | null = null;

  if (topKeys.length === 1 && topKeys[0] === "scores") {
    const scoresValue = topRecord.scores;
    if (Array.isArray(scoresValue)) {
      // Legacy compatibility: { scores: [{ i: number, s: number }, ...] } (no fabricated dimensions)
      const legacy = scoreResponseSchema.safeParse(raw);
      if (!legacy.success) return null;
      if (legacy.data.scores.length !== expectedLength) return null;
      const map = new Map<number, number>();
      for (const entry of legacy.data.scores) {
        if (entry.i < 0 || entry.i >= expectedLength) return null;
        if (map.has(entry.i)) return null;
        map.set(entry.i, entry.s);
      }
      parsed = { totals: map, dimensions: null };
    } else if (scoresValue && typeof scoresValue === "object" && !Array.isArray(scoresValue)) {
      // Legacy compatibility: { scores: { "0": 82, "1": 65, ... } } (no fabricated dimensions)
      const map = parseDirectScoreMap(
        scoresValue as Record<string, unknown>,
        expectedLength,
      );
      parsed = map ? { totals: map, dimensions: null } : null;
    } else {
      return null;
    }
  } else {
    // Primary 5-dimension format: { "0": [d0, d1, d2, d3, d4], ... }
    parsed = parseDimensionScoreMap(topRecord, expectedLength);
    if (!parsed) {
      // Legacy direct map compatibility: { "0": 82, "1": 65, ... } (no fabricated dimensions)
      const map = parseDirectScoreMap(topRecord, expectedLength);
      parsed = map ? { totals: map, dimensions: null } : null;
    }
  }

  if (!parsed || parsed.totals.size !== expectedLength) return null;

  // Reject unmodified all-zero responses
  let hasNonZero = false;
  for (const score of parsed.totals.values()) {
    if (score > 0) {
      hasNonZero = true;
      break;
    }
  }
  if (!hasNonZero) return null;

  return parsed;
}

export function validateBatchScores(
  raw: unknown,
  expectedLength: number,
): Map<number, number> | null {
  return validateBatchScoreEntries(raw, expectedLength)?.totals ?? null;
}

function cloneDimensionsMap(
  source: ReadonlyMap<string, DimensionScores> | null,
): Map<string, DimensionScores> | null {
  if (!source) return null;
  const out = new Map<string, DimensionScores>();
  for (const [id, dims] of source) {
    out.set(id, [dims[0], dims[1], dims[2], dims[3], dims[4]]);
  }
  return out;
}

function cloneAxisChoicesMap(
  source: ReadonlyMap<string, SelectedAxisChoices> | null,
): Map<string, SelectedAxisChoices> | null {
  if (!source) return null;
  const out = new Map<string, SelectedAxisChoices>();
  for (const [id, choices] of source) {
    out.set(id, [
      { ...choices[0] },
      { ...choices[1] },
      { ...choices[2] },
      { ...choices[3] },
      { ...choices[4] },
    ]);
  }
  return out;
}

interface CacheEntry {
  expiresAt: number;
  scores: Map<string, number>;
  dimensions: Map<string, DimensionScores> | null;
  axisChoices: Map<string, SelectedAxisChoices> | null;
}

/**
 * Shared in-flight outcome stores ONLY numeric scores, numeric 5-dimension
 * arrays, and rubric choice snapshots (never a caller's locale-specific
 * ranking text such as reasons, cautions, or tips).
 */
interface InFlightScoreOutcome {
  provider: "llm" | "rules";
  model: string | null;
  scores: Map<string, number> | null;
  dimensions: Map<string, DimensionScores> | null;
  axisChoices: Map<string, SelectedAxisChoices> | null;
  fallbackReason?: string;
  batchCount: number;
}

const scoreCache = new Map<string, CacheEntry>();
const inFlightCache = new Map<string, Promise<InFlightScoreOutcome>>();

interface AxisItemCacheEntry {
  expiresAt: number;
  choice: SelectedAxisChoice;
}

const MAX_AXIS_ITEM_CACHE_ENTRIES = 1024;
const axisItemCache = new Map<string, AxisItemCacheEntry>();
const axisBatchInFlightCache = new Map<
  string,
  Promise<
    | { ok: true; choices: Map<string, SelectedAxisChoice> }
    | { ok: false; reason: string }
  >
>();

export function clearMatchScoreCache() {
  scoreCache.clear();
  inFlightCache.clear();
  axisItemCache.clear();
  axisBatchInFlightCache.clear();
}

export interface SingleAxisBatchTask {
  axis: DimensionId;
  axisIndex: number;
  items: readonly SingleAxisRubricItem[];
}

export interface SingleAxisBatchPlan {
  /** For each petId, the 5 canonical item keys in DIMENSION_IDS order. */
  itemKeysByPetId: Map<string, readonly [string, string, string, string, string]>;
  /** Deduplicated, deterministically sorted items per axis. */
  uniqueItemsByAxis: Readonly<Record<DimensionId, readonly SingleAxisRubricItem[]>>;
  /** All single-axis batches (each at most batchSize unique items, capped at 6). */
  batches: readonly SingleAxisBatchTask[];
  /** Total number of single-axis batches across all 5 axes. */
  totalBatches: number;
}

function compareAscii(a: string, b: string): number {
  if (a < b) return -1;
  if (a > b) return 1;
  return 0;
}

export function buildSingleAxisBatchPlan(params: {
  answers: Answers;
  petIds: readonly string[];
  candidates: readonly ScoreCandidateInput[];
  batchSize?: number;
}): SingleAxisBatchPlan {
  const effectiveBatchSize = Math.max(
    1,
    Math.min(SCORE_BATCH_SIZE, Math.floor(params.batchSize ?? SCORE_BATCH_SIZE)),
  );
  const candidateById = new Map(params.candidates.map((c) => [c.id, c]));
  const itemKeysByPetId = new Map<
    string,
    readonly [string, string, string, string, string]
  >();
  const uniqueMaps: Record<DimensionId, Map<string, SingleAxisRubricItem>> = {
    routine: new Map(),
    activity: new Map(),
    noise: new Map(),
    care: new Map(),
    household: new Map(),
  };

  for (const petId of params.petIds) {
    const p = candidateById.get(petId);
    if (!p) continue;
    // Deliberately ignore hard-conflict flag and ranking order so axis evidence is strictly isolated.
    const rubrics = buildPetAxisRubrics(params.answers, petId, p, false);
    const keys: string[] = [];
    for (let axIdx = 0; axIdx < 5; axIdx++) {
      const axis = DIMENSION_IDS[axIdx];
      const r = rubrics.axes[axIdx];
      const key = computeAxisRubricItemKey(r);
      keys.push(key);
      if (!uniqueMaps[axis].has(key)) {
        uniqueMaps[axis].set(key, { ...r, key });
      }
    }
    itemKeysByPetId.set(petId, [
      keys[0],
      keys[1],
      keys[2],
      keys[3],
      keys[4],
    ]);
  }

  const uniqueItemsByAxis: Record<DimensionId, SingleAxisRubricItem[]> = {
    routine: [],
    activity: [],
    noise: [],
    care: [],
    household: [],
  };
  const batches: SingleAxisBatchTask[] = [];
  for (let axIdx = 0; axIdx < 5; axIdx++) {
    const axis = DIMENSION_IDS[axIdx];
    const sortedItems = [...uniqueMaps[axis].values()].sort((a, b) =>
      compareAscii(a.key, b.key),
    );
    uniqueItemsByAxis[axis] = sortedItems;
    for (let i = 0; i < sortedItems.length; i += effectiveBatchSize) {
      batches.push({
        axis,
        axisIndex: axIdx,
        items: sortedItems.slice(i, i + effectiveBatchSize),
      });
    }
  }

  return {
    itemKeysByPetId,
    uniqueItemsByAxis,
    batches,
    totalBatches: batches.length,
  };
}

function buildAxisItemCacheKey(model: string, itemKey: string): string {
  return createHash("sha256")
    .update(JSON.stringify({ v: 10, m: "single-axis", model, k: itemKey }))
    .digest("hex");
}

function getCachedAxisChoice(
  cacheKey: string,
  nowMs: number,
): SelectedAxisChoice | null {
  const entry = axisItemCache.get(cacheKey);
  if (!entry) return null;
  if (entry.expiresAt <= nowMs) {
    axisItemCache.delete(cacheKey);
    return null;
  }
  axisItemCache.delete(cacheKey);
  axisItemCache.set(cacheKey, entry);
  return { ...entry.choice };
}

function setCachedAxisChoice(
  cacheKey: string,
  choice: SelectedAxisChoice,
  ttlMs: number,
  nowMs: number,
) {
  if (ttlMs <= 0) return;
  for (const [k, v] of axisItemCache) {
    if (v.expiresAt <= nowMs) axisItemCache.delete(k);
  }
  while (axisItemCache.size >= MAX_AXIS_ITEM_CACHE_ENTRIES) {
    const oldestKey = axisItemCache.keys().next().value;
    if (oldestKey === undefined) break;
    axisItemCache.delete(oldestKey);
  }
  axisItemCache.set(cacheKey, {
    expiresAt: nowMs + ttlMs,
    choice: { ...choice },
  });
}

function buildAxisBatchFlightKey(
  model: string,
  axis: DimensionId,
  items: readonly SingleAxisRubricItem[],
): string {
  return createHash("sha256")
    .update(
      JSON.stringify({
        v: 10,
        m: "single-axis-batch",
        model,
        axis,
        keys: items.map((i) => i.key),
      }),
    )
    .digest("hex");
}

function buildCacheKey(
  model: string,
  anonAnswers: Record<string, string>,
  baseRanked: Ranked,
  candidateById: ReadonlyMap<string, ScoreCandidateInput>,
  strictRubric: boolean,
): string {
  const sortedAnswers = Object.entries(anonAnswers).sort(([a], [b]) =>
    a.localeCompare(b),
  );
  const canonicalPets = [...baseRanked]
    .sort((a, b) => a.petId.localeCompare(b.petId))
    .map((r) => {
      const p = candidateById.get(r.petId);
      return p
        ? [r.petId, toCompactAnonymousPet(p, 0, r.hard)]
        : [r.petId, null];
    });
  return createHash("sha256")
    .update(
      JSON.stringify({
        v: 7,
        m: strictRubric ? "axis-rubric" : "compat",
        model,
        a: sortedAnswers,
        p: canonicalPets,
      }),
    )
    .digest("hex");
}

function getCachedScores(
  key: string,
  nowMs: number,
): CacheEntry | null {
  const entry = scoreCache.get(key);
  if (!entry) return null;
  if (entry.expiresAt <= nowMs) {
    scoreCache.delete(key);
    return null;
  }
  // Refresh LRU order
  scoreCache.delete(key);
  scoreCache.set(key, entry);
  return entry;
}

function setCachedScores(
  key: string,
  scores: Map<string, number>,
  dimensions: Map<string, DimensionScores> | null,
  axisChoices: Map<string, SelectedAxisChoices> | null,
  ttlMs: number,
  maxEntries: number,
  nowMs: number,
) {
  if (ttlMs <= 0 || maxEntries <= 0) return;
  for (const [k, v] of scoreCache) {
    if (v.expiresAt <= nowMs) scoreCache.delete(k);
  }
  while (scoreCache.size >= maxEntries) {
    const oldestKey = scoreCache.keys().next().value;
    if (oldestKey === undefined) break;
    scoreCache.delete(oldestKey);
  }
  scoreCache.set(key, {
    expiresAt: nowMs + ttlMs,
    scores: new Map(scores),
    dimensions: cloneDimensionsMap(dimensions),
    axisChoices: cloneAxisChoicesMap(axisChoices),
  });
}

function stableOrderKey(petId: string): string {
  return createHash("sha256").update(`eight-029:${petId}`).digest("hex");
}

function stableShuffleById(items: Ranked): Ranked {
  return [...items]
    .map((item) => ({ item, key: stableOrderKey(item.petId) }))
    .sort((a, b) => a.key.localeCompare(b.key) || a.item.petId.localeCompare(b.item.petId))
    .map((entry) => entry.item);
}

function applyScoresAndSort(
  baseRanked: Ranked,
  scoreById: ReadonlyMap<string, number>,
): Ranked {
  return baseRanked
    .map((item) => {
      const rawScore = scoreById.get(item.petId);
      if (rawScore === undefined || !Number.isFinite(rawScore)) return item;
      const bounded = Math.max(0, Math.min(100, Math.round(rawScore)));
      const fitScore = item.hard ? Math.min(HARD_CONFLICT_CAP, bounded) : bounded;
      return { ...item, fitScore };
    })
    .sort((a, b) => b.fitScore - a.fitScore || a.petId.localeCompare(b.petId));
}

function runWithTimeout<T>(
  promise: Promise<T>,
  timeoutMs: number,
  controller: AbortController,
): Promise<T> {
  if (timeoutMs <= 0) {
    controller.abort(new DOMException("Timeout", "TimeoutError"));
    return Promise.reject(new IaiProviderError("timeout", false, 0));
  }
  let timer: ReturnType<typeof setTimeout> | undefined;
  const timeoutPromise = new Promise<never>((_, reject) => {
    timer = setTimeout(() => {
      controller.abort(new DOMException("Timeout", "TimeoutError"));
      reject(new IaiProviderError("timeout", false, timeoutMs));
    }, timeoutMs);
  });
  return Promise.race([promise, timeoutPromise]).finally(() => {
    if (timer !== undefined) clearTimeout(timer);
  });
}

export async function scoreCandidatesWithAi(params: {
  answers: Answers;
  baseRanked: Ranked;
  candidates: readonly ScoreCandidateInput[];
  provider?: AiScoreProvider;
  model?: string | null;
  options?: ScoreBatchOptions;
}): Promise<AiScoringResult> {
  const { answers, baseRanked, provider, options } = params;
  const model = params.model ?? IAI_MODEL;
  if (!provider || baseRanked.length === 0) {
    return {
      provider: "rules",
      model: null,
      rankings: baseRanked,
      dimensionsById: null,
      axisChoicesById: null,
      cacheHit: false,
      batchCount: 0,
    };
  }

  const strictRubric =
    options?.strictRubric === true || provider.mode === "axis-rubric";
  const batchSize = Math.max(
    1,
    Math.min(100, Math.floor(options?.batchSize ?? SCORE_BATCH_SIZE)),
  );
  const maxConcurrency = Math.max(
    1,
    Math.min(
      5,
      Math.floor(options?.maxConcurrency ?? DEFAULT_MAX_CONCURRENCY),
    ),
  );
  const overallTimeoutMs = Math.max(
    10,
    Math.floor(options?.overallTimeoutMs ?? DEFAULT_OVERALL_TIMEOUT_MS),
  );
  const cacheTtlMs = Math.max(
    0,
    Math.floor(options?.cacheTtlMs ?? DEFAULT_CACHE_TTL_MS),
  );
  const maxCacheEntries = Math.max(
    0,
    Math.floor(options?.maxCacheEntries ?? DEFAULT_MAX_CACHE_ENTRIES),
  );
  const useCache = options?.useCache !== false;
  const now = options?.now ?? (() => Date.now());

  const candidateById = new Map(params.candidates.map((c) => [c.id, c]));
  const anonAnswers = buildAnonymousScoreAnswers(answers);
  const cacheKey = buildCacheKey(
    model,
    anonAnswers,
    baseRanked,
    candidateById,
    strictRubric,
  );

  const materialize = (
    outcome: InFlightScoreOutcome,
    cacheHit: boolean,
  ): AiScoringResult => {
    if (outcome.provider === "llm" && outcome.scores) {
      return {
        provider: "llm",
        model: outcome.model,
        rankings: applyScoresAndSort(baseRanked, outcome.scores),
        dimensionsById: cloneDimensionsMap(outcome.dimensions),
        axisChoicesById: cloneAxisChoicesMap(outcome.axisChoices),
        cacheHit,
        batchCount: outcome.batchCount,
      };
    }
    return {
      provider: "rules",
      model: null,
      rankings: baseRanked,
      dimensionsById: null,
      axisChoicesById: null,
      ...(outcome.fallbackReason
        ? { fallbackReason: outcome.fallbackReason }
        : {}),
      cacheHit: false,
      batchCount: outcome.batchCount,
    };
  };

  if (strictRubric) {
    const effectiveBatchSize = Math.max(1, Math.min(SCORE_BATCH_SIZE, batchSize));
    const effectiveConcurrency = Math.max(1, Math.min(4, maxConcurrency));
    const plan = buildSingleAxisBatchPlan({
      answers,
      petIds: baseRanked.map((r) => r.petId),
      candidates: params.candidates,
      batchSize: effectiveBatchSize,
    });

    if (plan.itemKeysByPetId.size !== baseRanked.length) {
      return {
        provider: "rules",
        model: null,
        rankings: baseRanked,
        dimensionsById: null,
        axisChoicesById: null,
        fallbackReason: "missing_candidate_profile",
        cacheHit: false,
        batchCount: 0,
      };
    }

    const resolvedChoicesByKey = new Map<string, SelectedAxisChoice>();
    const pendingBatches: SingleAxisBatchTask[] = [];
    let cacheHits = 0;

    for (let axIdx = 0; axIdx < 5; axIdx++) {
      const axis = DIMENSION_IDS[axIdx];
      const uncached: SingleAxisRubricItem[] = [];
      for (const item of plan.uniqueItemsByAxis[axis]) {
        if (useCache) {
          const hit = getCachedAxisChoice(
            buildAxisItemCacheKey(model, item.key),
            now(),
          );
          if (hit) {
            resolvedChoicesByKey.set(item.key, hit);
            cacheHits += 1;
            continue;
          }
        }
        uncached.push(item);
      }
      for (let i = 0; i < uncached.length; i += effectiveBatchSize) {
        pendingBatches.push({
          axis,
          axisIndex: axIdx,
          items: uncached.slice(i, i + effectiveBatchSize),
        });
      }
    }

    let failedReason: string | undefined;
    let nextBatchIdx = 0;
    let fetchedBatchCount = 0;
    let sharedFlightCount = 0;
    const controllers: AbortController[] = [];
    const deadline = now() + overallTimeoutMs;

    const abortAll = () => {
      for (const c of controllers) {
        if (!c.signal.aborted) {
          c.abort(new DOMException("Batch aborted", "AbortError"));
        }
      }
    };

    const runSingleAxisBatch = async (
      task: SingleAxisBatchTask,
    ): Promise<
      | { ok: true; choices: Map<string, SelectedAxisChoice> }
      | { ok: false; reason: string }
    > => {
      const payload = buildSingleAxisUserContent(task.items);
      let retryNote: string | undefined;
      let lastFailureCode = "invalid_scores";

      for (let attempt = 0; attempt < 2; attempt++) {
        if (failedReason) return { ok: false, reason: failedReason };
        const remainingMs = deadline - now();
        if (remainingMs <= 0) {
          return { ok: false, reason: "timeout" };
        }
        const controller = new AbortController();
        controllers.push(controller);
        try {
          const raw = await runWithTimeout(
            provider.score(payload, {
              timeoutMs: remainingMs,
              signal: controller.signal,
              expectedLength: task.items.length,
              systemPrompt: buildSingleAxisSystemPrompt(task.axis, retryNote),
              ...(retryNote ? { retryNote } : {}),
            }),
            remainingMs,
            controller,
          );
          if (failedReason) return { ok: false, reason: failedReason };
          const outcome = validateSingleAxisBatchChoices(raw, task.items);
          if (outcome.ok) {
            return { ok: true, choices: outcome.choices };
          }
          lastFailureCode = outcome.reason;
          if (attempt === 0 && deadline - now() > MIN_RETRY_REMAINING_MS) {
            retryNote = `上次驗證失敗（${outcome.detail}）。請嚴格只回傳純JSON物件，key必須是 "0" 到 "${task.items.length - 1}" 共 ${task.items.length} 項，每個value必須是該項量尺列出的合法整數分數（不可回傳索引，例如{"0":20,"1":18}）。`;
            continue;
          }
          return { ok: false, reason: lastFailureCode };
        } catch (err) {
          if (
            err instanceof IaiProviderError &&
            err.retryable &&
            attempt === 0 &&
            deadline - now() > MIN_RETRY_REMAINING_MS
          ) {
            retryNote = `上次回覆無法解析為JSON。請只回傳純JSON物件，key必須是 "0" 到 "${task.items.length - 1}"，每個value必須是該項量尺列出的合法整數分數（不可回傳索引，例如{"0":20,"1":18}）。`;
            continue;
          }
          return {
            ok: false,
            reason:
              err instanceof IaiProviderError
                ? err.category
                : "provider_error",
          };
        }
      }

      return { ok: false, reason: lastFailureCode };
    };

    const worker = async () => {
      while (!failedReason) {
        const idx = nextBatchIdx++;
        if (idx >= pendingBatches.length) return;
        const task = pendingBatches[idx];
        const flightKey = buildAxisBatchFlightKey(model, task.axis, task.items);
        let outcomePromise = useCache
          ? axisBatchInFlightCache.get(flightKey)
          : undefined;
        let isShared = false;
        if (outcomePromise) {
          isShared = true;
          sharedFlightCount += 1;
        } else {
          fetchedBatchCount += 1;
          outcomePromise = runSingleAxisBatch(task);
          if (useCache) {
            axisBatchInFlightCache.set(
              flightKey,
              outcomePromise.finally(() => {
                axisBatchInFlightCache.delete(flightKey);
              }),
            );
          }
        }
        const batchResult = await outcomePromise;
        if (!batchResult.ok) {
          if (!failedReason) {
            failedReason = batchResult.reason;
            abortAll();
          }
          return;
        }
        for (const [itemKey, choice] of batchResult.choices) {
          resolvedChoicesByKey.set(itemKey, { ...choice });
          if (useCache && !isShared) {
            setCachedAxisChoice(
              buildAxisItemCacheKey(model, itemKey),
              choice,
              cacheTtlMs,
              now(),
            );
          }
        }
      }
    };

    if (pendingBatches.length > 0) {
      const workerCount = Math.min(effectiveConcurrency, pendingBatches.length);
      await Promise.all(Array.from({ length: workerCount }, () => worker()));
    }

    if (failedReason) {
      return {
        provider: "rules",
        model: null,
        rankings: baseRanked,
        dimensionsById: null,
        axisChoicesById: null,
        fallbackReason: failedReason,
        cacheHit: false,
        batchCount: pendingBatches.length,
      };
    }

    const scoreById = new Map<string, number>();
    const dimensionsById = new Map<string, DimensionScores>();
    const axisChoicesById = new Map<string, SelectedAxisChoices>();
    for (const r of baseRanked) {
      const keys = plan.itemKeysByPetId.get(r.petId);
      if (!keys) {
        return {
          provider: "rules",
          model: null,
          rankings: baseRanked,
          dimensionsById: null,
          axisChoicesById: null,
          fallbackReason: "incomplete_scores",
          cacheHit: false,
          batchCount: pendingBatches.length,
        };
      }
      const picked: SelectedAxisChoice[] = [];
      for (let axIdx = 0; axIdx < 5; axIdx++) {
        const ch = resolvedChoicesByKey.get(keys[axIdx]);
        if (!ch) {
          return {
            provider: "rules",
            model: null,
            rankings: baseRanked,
            dimensionsById: null,
            axisChoicesById: null,
            fallbackReason: "incomplete_scores",
            cacheHit: false,
            batchCount: pendingBatches.length,
          };
        }
        picked.push({ ...ch });
      }
      const dims: DimensionScores = [
        picked[0].score,
        picked[1].score,
        picked[2].score,
        picked[3].score,
        picked[4].score,
      ];
      scoreById.set(r.petId, sumDimensionScores(dims));
      dimensionsById.set(r.petId, dims);
      axisChoicesById.set(r.petId, [
        picked[0],
        picked[1],
        picked[2],
        picked[3],
        picked[4],
      ]);
    }

    return {
      provider: "llm",
      model,
      rankings: applyScoresAndSort(baseRanked, scoreById),
      dimensionsById,
      axisChoicesById,
      cacheHit:
        fetchedBatchCount === 0 && (cacheHits > 0 || sharedFlightCount > 0),
      batchCount: pendingBatches.length,
    };
  }

  if (useCache) {
    const cached = getCachedScores(cacheKey, now());
    if (cached) {
      return {
        provider: "llm",
        model,
        rankings: applyScoresAndSort(baseRanked, cached.scores),
        dimensionsById: cloneDimensionsMap(cached.dimensions),
        axisChoicesById: cloneAxisChoicesMap(cached.axisChoices),
        cacheHit: true,
        batchCount: 0,
      };
    }
    const existingFlight = inFlightCache.get(cacheKey);
    if (existingFlight) {
      const outcome = await existingFlight;
      return materialize(outcome, outcome.provider === "llm");
    }
  }

  const execute = async (): Promise<InFlightScoreOutcome> => {
    const deadline = now() + overallTimeoutMs;
    const shuffled = stableShuffleById(baseRanked);
    const batches: Ranked[] = [];
    for (let i = 0; i < shuffled.length; i += batchSize) {
      batches.push(shuffled.slice(i, i + batchSize));
    }

    const scoreById = new Map<string, number>();
    const dimensionsById = new Map<string, DimensionScores>();
    let allBatchesHaveDimensions = true;
    let failedReason: string | undefined;
    let nextBatchIdx = 0;
    const controllers: AbortController[] = [];

    const abortAll = () => {
      for (const c of controllers) {
        if (!c.signal.aborted) {
          c.abort(new DOMException("Batch aborted", "AbortError"));
        }
      }
    };

    const worker = async () => {
      while (!failedReason) {
        const idx = nextBatchIdx++;
        if (idx >= batches.length) return;
        const batch = batches[idx];
        const compactPets: CompactScorePet[] = [];
        for (let pos = 0; pos < batch.length; pos++) {
          const r = batch[pos];
          const p = candidateById.get(r.petId);
          if (!p) {
            failedReason = "missing_candidate_profile";
            abortAll();
            return;
          }
          compactPets.push(toCompactAnonymousPet(p, pos, r.hard));
        }
        const payload = buildBatchScoreUserContent(anonAnswers, compactPets);

        let retryNote: string | undefined;
        let validated: ParsedBatchScores | null = null;
        const lastFailureCode = "invalid_scores";

        for (let attempt = 0; attempt < 2; attempt++) {
          if (failedReason) return;
          const remainingMs = deadline - now();
          if (remainingMs <= 0) {
            failedReason = "timeout";
            abortAll();
            return;
          }
          const controller = new AbortController();
          controllers.push(controller);
          try {
            const raw = await runWithTimeout(
              provider.score(payload, {
                timeoutMs: remainingMs,
                signal: controller.signal,
                expectedLength: batch.length,
                ...(retryNote ? { retryNote } : {}),
              }),
              remainingMs,
              controller,
            );
            if (failedReason) return;
            validated = validateBatchScoreEntries(raw, batch.length);
            if (validated) break;
            if (attempt === 0 && deadline - now() > MIN_RETRY_REMAINING_MS) {
              retryNote = `上次格式、長度或編號不完整。請只回傳純JSON物件，key必須完整包含 "0" 到 "${batch.length - 1}" 共 ${batch.length} 個編號，不得缺漏或多餘，每個value必須是剛好5個0到20整數的陣列（依序為作息與獨處、活動與空間、聲量與環境、整理與照護、家庭相處），不可全部為0。`;
              continue;
            }
            failedReason = "invalid_scores";
            abortAll();
            return;
          } catch (err) {
            if (
              err instanceof IaiProviderError &&
              err.retryable &&
              attempt === 0 &&
              deadline - now() > MIN_RETRY_REMAINING_MS
            ) {
              retryNote = `上次回覆無法解析為JSON。請只回傳純JSON物件，key必須完整包含 "0" 到 "${batch.length - 1}" 共 ${batch.length} 個編號，每個value為剛好5個0到20整數的陣列。`;
              continue;
            }
            if (!failedReason) {
              failedReason =
                err instanceof IaiProviderError
                  ? err.category
                  : "provider_error";
              abortAll();
            }
            return;
          }
        }

        if (!validated) {
          failedReason = lastFailureCode;
          abortAll();
          return;
        }
        if (!validated.dimensions) {
          allBatchesHaveDimensions = false;
        }
        for (let pos = 0; pos < batch.length; pos++) {
          const petId = batch[pos].petId;
          scoreById.set(petId, validated.totals.get(pos)!);
          if (validated.dimensions) {
            const d = validated.dimensions.get(pos)!;
            dimensionsById.set(petId, [d[0], d[1], d[2], d[3], d[4]]);
          }
        }
      }
    };

    const workerCount = Math.min(maxConcurrency, batches.length);
    await Promise.all(Array.from({ length: workerCount }, () => worker()));

    if (failedReason || scoreById.size !== baseRanked.length) {
      return {
        provider: "rules",
        model: null,
        scores: null,
        dimensions: null,
        axisChoices: null,
        fallbackReason: failedReason ?? "incomplete_scores",
        batchCount: batches.length,
      };
    }

    const clonedScores = new Map(scoreById);
    const finalDimensions =
      allBatchesHaveDimensions && dimensionsById.size === baseRanked.length
        ? cloneDimensionsMap(dimensionsById)
        : null;
    if (useCache) {
      setCachedScores(
        cacheKey,
        clonedScores,
        finalDimensions,
        null,
        cacheTtlMs,
        maxCacheEntries,
        now(),
      );
    }

    return {
      provider: "llm",
      model,
      scores: clonedScores,
      dimensions: finalDimensions,
      axisChoices: null,
      batchCount: batches.length,
    };
  };

  if (!useCache) {
    return materialize(await execute(), false);
  }

  const flight = execute().finally(() => {
    inFlightCache.delete(cacheKey);
  });
  inFlightCache.set(cacheKey, flight);
  return materialize(await flight, false);
}
