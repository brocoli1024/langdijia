import type { CredibilityStatus, QualityBreakdown, QualityDeduction } from "./quality";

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
  qualityBreakdown?: QualityBreakdown | null;
  qualityDeductions?: readonly QualityDeduction[];
  credibility?: CredibilityStatus;
  scenarioVet20k?: number;
  scenarioMoveBan?: number;
  scenarioBehavior?: number;
  scenarioLongAway?: number;
  scenarioFamilyOppose?: number;
  scenarioPetConflict?: number;
  scenarioSeniorCare?: number;
  hasExistingPets?: boolean;
}

export interface Animal {
  size: string;
  energy: number;
  independence: number;
  ageMonths: number;
  specialNeeds: string | boolean | null;
}

export type Advice = "approve" | "visit" | "discuss";

export const CONDITION_MAXIMA = {
  environment: 20,
  economy: 20,
  companionship: 20,
  knowledge: 15,
  commitment: 15,
  contingency: 10,
} as const;

export const LEGACY_CONDITION_MAXIMA = {
  environment: 20,
  permission: 15,
  family: 15,
  companionship: 15,
  welfare: 15,
  continuity: 10,
  preparation: 10,
} as const;

export function hardFlagScoreCap(hardCount: number): number {
  if (!Number.isFinite(hardCount) || hardCount <= 0) return 100;
  return Math.max(0, 79 - 4 * Math.floor(hardCount));
}

export function combineCompositeScore(
  objectiveScore: number,
  qualityScore: number | null,
  cap: number | null,
): { total: number; weighted: number; capped: boolean } {
  const safeObjective = Math.max(0, Math.min(100, Math.round(objectiveScore)));
  const weighted =
    typeof qualityScore === "number" && Number.isFinite(qualityScore)
      ? Math.round(
          safeObjective * 0.7 +
            Math.max(0, Math.min(100, Math.round(qualityScore))) * 0.3,
        )
      : safeObjective;
  const total = Math.min(weighted, cap ?? 100);
  return {
    total,
    weighted,
    capped: total < weighted,
  };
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
  const baseForWeight = objectiveScore ?? rawTotal;
  const combined = combineCompositeScore(baseForWeight, qualityScore, cap);
  const total = Math.min(rawTotal, combined.total);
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

function scenarioPoints(val: number | undefined, max: number, fallback: number): number {
  if (val === 2) return max;
  if (val === 1) return Math.round(max * 0.5);
  if (val === 0) return 0;
  return fallback;
}

/**
 * Scores an adoption application with:
 * - Objective condition score (100):
 *   environment 20, economy 20, companionship 20, knowledge 15, commitment 15, contingency 10
 * - Quality score (100):
 *   completeness 25, consistency 30, specificity 20, reasonableness 25
 * - Final total: Math.round(objective * 0.7 + quality * 0.3), then capped by safety cap.
 */
export function scoreApplication(a: Evidence, p: Animal) {
  const highEnergyDog = p.size === "L" && p.energy >= 4;
  const contradictoryHours = a.home + a.alone > 24;
  const reserveLevel =
    typeof a.reserve === "number" ? a.reserve : a.reserve ? 2 : 0;
  const reserveEconomyPoints =
    reserveLevel >= 2 ? 8 : reserveLevel >= 1 ? 4 : 0;
  const vet20kFallback = a.budget && reserveLevel >= 2 ? 4 : reserveLevel >= 1 ? 2 : 0;
  const vet20kPoints = scenarioPoints(a.scenarioVet20k, 4, vet20kFallback);

  const environment =
    (a.safe ? 7 : 0) +
    (a.rest ? 4 : 0) +
    (a.space >= 2 || !highEnergyDog ? 3 : 0) +
    (a.community ? 3 : 0) +
    (!a.rental || a.permission ? 3 : 0);

  const economy = (a.budget ? 8 : 0) + reserveEconomyPoints + vet20kPoints;

  const companionship = contradictoryHours
    ? 0
    : (a.alone <= (p.ageMonths < 12 ? 4 : 6 + p.independence) ? 12 : 0) +
      (a.home >= (p.independence >= 4 ? 4 : 6) ? 8 : 0);

  const petConflictDeduction =
    a.hasExistingPets && a.scenarioPetConflict === 0 ? 3 : 0;
  const knowledge = Math.max(
    0,
    (a.years > 0 ? 5 : 0) +
      scenarioPoints(a.scenarioBehavior, 5, 5) +
      (!a.severeAllergy ? 3 : 0) +
      (!a.child || !highEnergyDog ? 2 : 0) -
      petConflictDeduction,
  );

  const commitment =
    (a.family ? 5 : 0) +
    Math.round((7 * Math.max(0, Math.min(7, a.commitments))) / 7) +
    ((a.updates ?? true) ? 3 : 0);

  const scenarioContingencyValues = [
    a.scenarioMoveBan,
    a.scenarioLongAway,
    a.scenarioFamilyOppose,
    a.scenarioSeniorCare,
  ].filter((v): v is number => v !== undefined);
  const scenarioContingencyPoints =
    scenarioContingencyValues.length > 0
      ? Math.round(
          (3 *
            scenarioContingencyValues.reduce((sum, v) => sum + v / 2, 0)) /
            scenarioContingencyValues.length,
        )
      : 3;
  const contingency =
    (a.continuity ? 4 : 0) +
    ((a.travel ?? true) ? 3 : 0) +
    scenarioContingencyPoints;

  const breakdown = {
    environment,
    economy,
    companionship,
    knowledge,
    commitment,
    contingency,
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
    a.scenarioMoveBan === 0 && "scenario_move_return_risk",
    a.scenarioLongAway === 0 && "scenario_long_away_unattended",
    a.hasExistingPets && a.scenarioPetConflict === 0 && "scenario_pet_conflict_risk",
    a.scenarioFamilyOppose === 0 && "scenario_family_oppose_rehome",
    a.scenarioBehavior === 0 && "scenario_behavior_giveup",
    a.scenarioSeniorCare === 0 && "scenario_senior_unwilling",
    a.scenarioVet20k === 0 && "scenario_vet20k_unprepared",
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
  const combined = combineCompositeScore(
    objectiveScore,
    qualityScore,
    effectiveCap,
  );

  return {
    total: combined.total,
    weightedScore: combined.weighted,
    objectiveScore,
    qualityScore,
    qualityBreakdown: a.qualityBreakdown ?? null,
    deductions: a.qualityDeductions ?? [],
    cap: effectiveCap,
    capped: combined.total < combined.weighted,
    breakdown,
    hard,
    soft,
    advice: applicationAdvice(
      combined.total,
      hard,
      a.credibility,
      qualityScore,
    ),
  };
}
