export type ScoreBandId =
  | "all"
  | "100"
  | "90-99"
  | "80-89"
  | "70-79"
  | "below-70";

export type ConcreteScoreBandId = Exclude<ScoreBandId, "all">;

export const SCORE_BAND_IDS: readonly ScoreBandId[] = [
  "all",
  "100",
  "90-99",
  "80-89",
  "70-79",
  "below-70",
] as const;

export interface CompactRankingSnapshot {
  petId: string;
  fitScore: number;
  hard: boolean;
}

function clampScore(value: number): number {
  if (!Number.isFinite(value)) return 0;
  return Math.max(0, Math.min(100, Math.round(value)));
}

export function classifyScoreBand(fitScore: number): ConcreteScoreBandId {
  const score = clampScore(fitScore);
  if (score === 100) return "100";
  if (score >= 90) return "90-99";
  if (score >= 80) return "80-89";
  if (score >= 70) return "70-79";
  return "below-70";
}

export function scoreBandLabel(band: ScoreBandId, en: boolean): string {
  switch (band) {
    case "all":
      return en ? "All" : "全部";
    case "100":
      return "100%";
    case "90-99":
      return "90–99%";
    case "80-89":
      return "80–89%";
    case "70-79":
      return "70–79%";
    case "below-70":
      return en ? "Under 70%" : "未滿 70%";
  }
}

export function countByScoreBand(
  items: readonly { fitScore: number }[],
): Record<ScoreBandId, number> {
  const counts: Record<ScoreBandId, number> = {
    all: items.length,
    "100": 0,
    "90-99": 0,
    "80-89": 0,
    "70-79": 0,
    "below-70": 0,
  };
  for (const item of items) {
    counts[classifyScoreBand(item.fitScore)] += 1;
  }
  return counts;
}

export function filterByScoreBand<T extends { fitScore: number }>(
  items: readonly T[],
  band: ScoreBandId,
): T[] {
  if (band === "all") return [...items];
  return items.filter((item) => classifyScoreBand(item.fitScore) === band);
}

/**
 * Builds a minimal, sorted snapshot `{ petId, fitScore, hard }` for storage in
 * `MatchResult.results.allRankings`. Overrides scores for any pets present in
 * `batchRankings` so the stored snapshot stays consistent with the displayed
 * top-5 batch, and strips all other fields (never storing preference weights).
 */
export function toCompactRankingSnapshots(
  ranked: readonly CompactRankingSnapshot[],
  batchRankings: readonly { petId: string; fitScore: number }[] = [],
): CompactRankingSnapshot[] {
  const scoreOverrides = new Map<string, number>();
  for (const item of batchRankings) {
    if (
      typeof item.petId === "string" &&
      item.petId.length > 0 &&
      Number.isFinite(item.fitScore)
    ) {
      scoreOverrides.set(item.petId, clampScore(item.fitScore));
    }
  }

  const seen = new Set<string>();
  const out: CompactRankingSnapshot[] = [];
  for (const item of ranked) {
    if (typeof item.petId !== "string" || item.petId.length === 0) continue;
    if (seen.has(item.petId)) continue;
    seen.add(item.petId);
    const fitScore = scoreOverrides.get(item.petId) ?? clampScore(item.fitScore);
    out.push({
      petId: item.petId,
      fitScore,
      hard: item.hard === true,
    });
  }

  return out.sort(
    (a, b) => b.fitScore - a.fitScore || a.petId.localeCompare(b.petId),
  );
}

/**
 * Parses `allRankings` from stored `MatchResult.results` JSON.
 * Returns `null` for legacy records that lack a valid `allRankings` snapshot
 * so callers prompt the user to rerun instead of fabricating rankings.
 */
export function parseAllRankings(
  raw: string | null | undefined,
): CompactRankingSnapshot[] | null {
  if (!raw) return null;
  try {
    const parsed: unknown = JSON.parse(raw);
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
      return null;
    }
    const rawList = (parsed as { allRankings?: unknown }).allRankings;
    if (!Array.isArray(rawList)) return null;

    const seen = new Set<string>();
    const out: CompactRankingSnapshot[] = [];
    for (const entry of rawList) {
      if (!entry || typeof entry !== "object" || Array.isArray(entry)) continue;
      const obj = entry as {
        petId?: unknown;
        fitScore?: unknown;
        hard?: unknown;
      };
      if (typeof obj.petId !== "string" || obj.petId.length === 0) continue;
      if (typeof obj.fitScore !== "number" || !Number.isFinite(obj.fitScore)) {
        continue;
      }
      if (typeof obj.hard !== "boolean") continue;
      if (seen.has(obj.petId)) continue;
      seen.add(obj.petId);
      out.push({
        petId: obj.petId,
        fitScore: clampScore(obj.fitScore),
        hard: obj.hard,
      });
    }

    if (rawList.length > 0 && out.length === 0) return null;
    return out.sort(
      (a, b) => b.fitScore - a.fitScore || a.petId.localeCompare(b.petId),
    );
  } catch {
    return null;
  }
}
