import type { AiProvider } from "./matching";
import { omniMatchPrompt } from "./prompts/omni";

export const IAI_ENDPOINT =
  "https://www.iai.nkust.edu.tw/aihub/v1/chat/completions";
export const IAI_MODEL = "Furen-omni";
export const IAI_TIMEOUT_MS = 60_000;

export const iaiMatchPrompt = omniMatchPrompt;

export type IaiErrorCategory =
  | "timeout"
  | "network"
  | "redirect"
  | "http_auth"
  | "http_quota"
  | "http_server"
  | "http_client"
  | "invalid_response"
  | "invalid_json";

export interface IaiUsage {
  promptTokens?: number;
  completionTokens?: number;
  totalTokens?: number;
}

export interface IaiCallMeta {
  status: number;
  durationMs: number;
  usage?: IaiUsage;
  responseCost?: number;
}

export interface IaiErrorDetail {
  status?: number;
  durationMs: number;
}

export interface IaiProviderOptions {
  apiKey: string;
  systemPrompt?: string;
  fetchImpl?: typeof fetch;
  timeoutMs?: number;
  onMeta?: (meta: IaiCallMeta) => void;
  onError?: (category: IaiErrorCategory, detail: IaiErrorDetail) => void;
}

export class IaiProviderError extends Error {
  readonly category: IaiErrorCategory;
  readonly retryable: boolean;
  readonly status?: number;
  readonly durationMs: number;

  constructor(
    category: IaiErrorCategory,
    retryable: boolean,
    durationMs: number,
    status?: number,
  ) {
    super(`IAI provider error: ${category}`);
    this.name = "IaiProviderError";
    this.category = category;
    this.retryable = retryable;
    this.durationMs = durationMs;
    this.status = status;
  }
}

function parseIaiMatchUserIds(raw: string | undefined): Set<string> {
  const allowed = new Set<string>();
  if (!raw) return allowed;
  for (const part of raw.split(",")) {
    const id = part.trim();
    if (!id || id.includes("*") || id.includes("?")) continue;
    allowed.add(id);
  }
  return allowed;
}

export function isIaiMatchEnabled(
  env: Readonly<Record<string, string | undefined>> = process.env,
  userId?: string,
): boolean {
  if (!env.IAI_API_KEY?.trim()) return false;
  if (env.NODE_ENV === "development") return true;
  if (env.NODE_ENV !== "production") return false;
  if (!userId) return false;
  const trimmedUserId = userId.trim();
  if (!trimmedUserId || trimmedUserId !== userId) return false;
  if (trimmedUserId.includes("*") || trimmedUserId.includes("?")) return false;
  return parseIaiMatchUserIds(env.IAI_MATCH_USER_IDS).has(trimmedUserId);
}

export function parseJsonWithFence(content: string): unknown {
  const trimmed = content.trim();
  const fenced = /^```(?:json)?[ \t]*(?:\r?\n)?([\s\S]*?)(?:\r?\n)?```$/i.exec(
    trimmed,
  );
  const jsonText = fenced ? fenced[1].trim() : trimmed;
  return JSON.parse(jsonText);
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
  const record = usage as Record<string, unknown>;
  const promptTokens = parseNonNegativeFiniteNumber(record.prompt_tokens);
  const completionTokens = parseNonNegativeFiniteNumber(
    record.completion_tokens,
  );
  const totalTokens = parseNonNegativeFiniteNumber(record.total_tokens);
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

function extractMessageContent(body: unknown): string | undefined {
  if (!body || typeof body !== "object") return undefined;
  const choices = (body as { choices?: unknown }).choices;
  if (!Array.isArray(choices) || choices.length === 0) return undefined;
  const first = choices[0];
  if (!first || typeof first !== "object") return undefined;
  const message = (first as { message?: unknown }).message;
  if (!message || typeof message !== "object") return undefined;
  const content = (message as { content?: unknown }).content;
  return typeof content === "string" ? content : undefined;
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

export function createIaiProvider(options: IaiProviderOptions): AiProvider {
  const apiKey = options.apiKey.trim();
  const systemPrompt = options.systemPrompt ?? iaiMatchPrompt;
  const fetchImpl = options.fetchImpl ?? globalThis.fetch;
  const timeoutMs = options.timeoutMs ?? IAI_TIMEOUT_MS;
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
    mode: "omni",
    async explain(payload: string): Promise<unknown> {
      const startedAt = Date.now();
      let response: Response;
      try {
        response = await fetchImpl(IAI_ENDPOINT, {
          method: "POST",
          redirect: "manual",
          signal: AbortSignal.timeout(timeoutMs),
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
            max_tokens: 2400,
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

      const content = extractMessageContent(body);
      if (content === undefined) {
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
