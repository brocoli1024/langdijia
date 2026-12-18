import type { CredibilityStatus } from "./quality";

export interface Evidence {
  adult: boolean;
  rental: boolean;
  permission: boolean;
  community: boolean;
  safe: boolean;
  rest: boolean;
  space: number;
  family: boolean;
  child: boolean;
  severeAllergy: boolean;
  home: number;
  alone: number;
  commitments: number;
  years: number;
  updates?: boolean;
  continuity: boolean;
  budget: boolean;
  reserve: boolean | number;
  travel?: boolean;
  qualityHardFlags?: readonly string[];
  qualityCap?: number | null;
  qualityScore?: number | null;
  credibility?: CredibilityStatus;
}
export interface Animal {
  size: string;
  energy: number;
  independence: number;
  ageMonths: number;
  specialNeeds: string | boolean | null;
}
export type Advice = "approve" | "visit" | "discuss";
export function hardFlagScoreCap(hardCount: number): number {
  if (!Number.isFinite(hardCount) || hardCount <= 0) return 100;
  return Math.max(0, 79 - 4 * Math.floor(hardCount));
}
export function applicationAdvice(
  total: number,
  hard: readonly string[] = [],
  credibility?: CredibilityStatus,
  qualityScore?: number | null,
): Advice {
  if (
    credibility === "low" ||
    (typeof qualityScore === "number" && qualityScore < 60)
  ) {
    return "discuss";
  }
  if (
    hard.length > 0 ||
    credibility === "medium" ||
    credibility === "unavailable" ||
    (typeof qualityScore === "number" && qualityScore < 100)
  ) {
    return total >= 60 ? "visit" : "discuss";
  }
  return total >= 80 ? "approve" : total >= 60 ? "visit" : "discuss";
}
export interface StoredFlags {
  hard: string[];
  soft: string[];
}
export interface CalibratedScore {
  total: number;
  rawTotal: number;
  objectiveScore: number | null;
  qualityScore: number | null;
  cap: number | null;
  capped: boolean;
  breakdown: Record<string, number>;
  hard: string[];
  soft: string[];
  advice: Advice;
}
function parseStoredFlags(raw: unknown): StoredFlags {
  let obj: unknown = raw;
  if (typeof raw === "string") {
    try {
      obj = JSON.parse(raw);
    } catch {
      return { hard: [], soft: [] };
    }
  }
  if (!obj || typeof obj !== "object" || Array.isArray(obj)) {
    return { hard: [], soft: [] };
  }
  const rec = obj as Record<string, unknown>;
  const toList = (v: unknown) =>
    Array.isArray(v)
      ? v.filter((x): x is string => typeof x === "string" && x.length > 0)
      : [];
  return { hard: toList(rec.hard), soft: toList(rec.soft) };
}
function parseStoredBreakdown(raw: unknown): Record<string, number> {
  let obj: unknown = raw;
  if (typeof raw === "string") {
    try {
      obj = JSON.parse(raw);
    } catch {
      return {};
    }
  }
  if (!obj || typeof obj !== "object" || Array.isArray(obj)) return {};
  const result: Record<string, number> = {};
  for (const [k, v] of Object.entries(obj as Record<string, unknown>)) {
    if (typeof v === "number" && Number.isFinite(v) && v >= 0) {
      result[k] = v;
    }
  }
  return result;
}
function mergeUnique(
  base: readonly string[],
  extra?: readonly string[],
): string[] {
  const result = [...base];
  if (extra) {
    for (const item of extra) {
      if (item && !result.includes(item)) result.push(item);
    }
  }
  return result;
}
function combineCaps(
  hardCount: number,
  maxScoreCap?: number | null,
): number | null {
  const hardCap = hardCount > 0 ? hardFlagScoreCap(hardCount) : null;
  const extraCap =
    typeof maxScoreCap === "number" && Number.isFinite(maxScoreCap)
      ? Math.max(0, Math.min(100, Math.floor(maxScoreCap)))
      : null;
  if (hardCap !== null && extraCap !== null) return Math.min(hardCap, extraCap);
  return hardCap ?? extraCap;
}
export function calibrateStoredScore(input: {
  suitabilityScore: number;
  scoreBreakdown?: Record<string, number> | string | null;
  flags?: { hard?: readonly string[]; soft?: readonly string[] } | string | null;
  extraHard?: readonly string[];
  maxScoreCap?: number | null;
  qualityScore?: number | null;
  credibility?: CredibilityStatus;
}): CalibratedScore {
  const rawTotal = Number.isFinite(input.suitabilityScore)
    ? Math.max(0, Math.min(100, Math.round(input.suitabilityScore)))
    : 0;
  const parsedFlags = parseStoredFlags(input.flags);
  const hard = mergeUnique(parsedFlags.hard, input.extraHard);
  const soft = parsedFlags.soft;
  const breakdown = parseStoredBreakdown(input.scoreBreakdown);
  const breakdownEntries = Object.values(breakdown);
  const objectiveScore =
    breakdownEntries.length > 0
      ? breakdownEntries.reduce((acc, v) => acc + v, 0)
      : null;
  const qualityScore =
    typeof input.qualityScore === "number" && Number.isFinite(input.qualityScore)
      ? Math.max(0, Math.min(100, Math.round(input.qualityScore)))
      : null;
  const cap = combineCaps(hard.length, input.maxScoreCap);
  const total = Math.min(rawTotal, qualityScore ?? 100, cap ?? 100);
  return {
    total,
    rawTotal,
    objectiveScore,
    qualityScore,
    cap,
    capped: total < (objectiveScore ?? rawTotal),
    breakdown,
    hard,
    soft,
    advice: applicationAdvice(total, hard, input.credibility, qualityScore),
  };
}
export function scoreApplication(a: Evidence, p: Animal) {
  const highEnergyDog = p.size === "L" && p.energy >= 4;
  const contradictoryHours = a.home + a.alone > 24;
  const reservePoints =
    typeof a.reserve === "number"
      ? a.reserve >= 2
        ? 5
        : a.reserve >= 1
          ? 3
          : 0
      : a.reserve
        ? 5
        : 0;
  const breakdown = {
    environment:
      (a.safe ? 9 : 0) +
      (a.rest ? 6 : 0) +
      (a.space >= 2 || !highEnergyDog ? 5 : 0),
    permission: (a.community ? 7 : 0) + (!a.rental || a.permission ? 8 : 0),
    family:
      (a.family ? 8 : 0) +
      (!a.severeAllergy ? 4 : 0) +
      (!a.child || !highEnergyDog ? 3 : 0),
    companionship: contradictoryHours
      ? 0
      : (a.alone <= (p.ageMonths < 12 ? 4 : 6 + p.independence) ? 9 : 0) +
        (a.home >= (p.independence >= 4 ? 4 : 6) ? 6 : 0),
    welfare: Math.round((15 * Math.max(0, Math.min(7, a.commitments))) / 7),
    continuity: (a.years > 0 ? 2 : 0) + ((a.updates ?? true) ? 8 : 0),
    preparation: (a.budget ? 5 : 0) + reservePoints,
  };
  const baseHard = [
    !a.adult && "age",
    a.rental && !a.permission && "permission",
    !a.family && "family",
    a.commitments < 7 && "commitments",
    a.severeAllergy && "allergy",
    !a.continuity && "future",
    contradictoryHours && "schedule",
    a.travel === false && "travel",
  ].filter((x): x is string => !!x);
  const hard = mergeUnique(baseHard, a.qualityHardFlags);
  const soft = [
    a.alone > 10 && "alone",
    !a.safe && "safety",
    a.child && highEnergyDog && "children",
    a.years === 0 && !!p.specialNeeds && "experience",
  ].filter((x): x is string => !!x);
  const objectiveScore = Object.values(breakdown).reduce((x, y) => x + y, 0);
  const qualityScore =
    typeof a.qualityScore === "number" && Number.isFinite(a.qualityScore)
      ? Math.max(0, Math.min(100, Math.round(a.qualityScore)))
      : null;
  const effectiveCap = combineCaps(hard.length, a.qualityCap);
  const total = Math.min(
    objectiveScore,
    qualityScore ?? 100,
    effectiveCap ?? 100,
  );
  return {
    total,
    objectiveScore,
    qualityScore,
    cap: effectiveCap,
    capped: total < objectiveScore,
    breakdown,
    hard,
    soft,
    advice: applicationAdvice(total, hard, a.credibility, qualityScore),
  };
}
