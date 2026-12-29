export type MatchProviderKind = "llm" | "rules";

/**
 * Shared client request timeout aligned with server-side worst case:
 * AI batch scoring (25s) + AI explanation (60s) + retry/DB overhead buffer.
 */
export const MATCH_CLIENT_TIMEOUT_MS = 105_000;

export interface MatchSources {
  scoringProvider: MatchProviderKind;
  scoringModel: string | null;
  scoringFallbackReason: string | null;
  explanationProvider: MatchProviderKind;
  explanationModel: string | null;
}

/**
 * Resolves distinct scoring and explanation sources from stored
 * MatchResult.results JSON, preserving honesty for legacy records:
 * legacy records without an explicit `scoringProvider` field used AI
 * only for explanations, so scoring MUST resolve to "rules".
 */
export function resolveMatchSources(
  raw: string | null | undefined,
  legacyProvider?: string | null,
  legacyModel?: string | null,
): MatchSources {
  const legacyExplain: MatchProviderKind =
    legacyProvider === "llm" ? "llm" : "rules";
  if (!raw) {
    return {
      scoringProvider: "rules",
      scoringModel: null,
      scoringFallbackReason: null,
      explanationProvider: legacyExplain,
      explanationModel: legacyExplain === "llm" ? (legacyModel ?? null) : null,
    };
  }
  try {
    const parsed: unknown = JSON.parse(raw);
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
      throw new Error("invalid");
    }
    const obj = parsed as Record<string, unknown>;
    const scoringProvider: MatchProviderKind =
      obj.scoringProvider === "llm" ? "llm" : "rules";
    const explanationProvider: MatchProviderKind =
      obj.explanationProvider === "llm"
        ? "llm"
        : obj.explanationProvider === "rules"
          ? "rules"
          : obj.provider === "llm"
            ? "llm"
            : legacyExplain;
    const scoringModel =
      scoringProvider === "llm"
        ? typeof obj.scoringModel === "string"
          ? obj.scoringModel
          : (legacyModel ?? null)
        : null;
    const explanationModel =
      explanationProvider === "llm"
        ? typeof obj.explanationModel === "string"
          ? obj.explanationModel
          : (legacyModel ?? null)
        : null;
    const scoringFallbackReason =
      typeof obj.scoringFallbackReason === "string" &&
      obj.scoringFallbackReason.trim()
        ? obj.scoringFallbackReason.trim()
        : null;
    return {
      scoringProvider,
      scoringModel,
      scoringFallbackReason,
      explanationProvider,
      explanationModel,
    };
  } catch {
    return {
      scoringProvider: "rules",
      scoringModel: null,
      scoringFallbackReason: null,
      explanationProvider: legacyExplain,
      explanationModel: legacyExplain === "llm" ? (legacyModel ?? null) : null,
    };
  }
}
