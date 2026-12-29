import {
  assessResponseQuality,
  QUALITY_ANSWER_KEYS,
  UNAVAILABLE_QUALITY_ASSESSMENT,
  type ResponseQualityAssessment,
} from "../../lib/adoption/quality";
import {
  applicationAdvice,
  calibrateStoredScore,
  combineCompositeScore,
  hardFlagScoreCap,
  scoreApplication,
  type Animal,
  type CalibratedScore,
} from "../../lib/adoption/scoring";
import { evidence } from "../../features/forms/fields";
import { open } from "./private-data";

export interface StoredApplicationAssessment extends CalibratedScore {
  credibility: ResponseQualityAssessment;
}

export interface StoredApplicationInput {
  suitabilityScore: number;
  scoreBreakdown?: Record<string, number> | string | null;
  flags?: { hard?: readonly string[]; soft?: readonly string[] } | string | null;
  answers?: string | null;
  pet?: Animal | null;
}

export interface DecryptedApplicationPayload {
  answers?: Record<string, string>;
  supplement?: string;
}

export function openApplicationPayload(
  rawAnswers: string | null | undefined,
): DecryptedApplicationPayload | null {
  if (!rawAnswers || rawAnswers === "{}") return null;
  try {
    const parsed = open<unknown>(rawAnswers);
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
      return null;
    }
    const record = parsed as Record<string, unknown>;
    const rawMap = record.answers;
    let answers: Record<string, string> | undefined;
    if (rawMap && typeof rawMap === "object" && !Array.isArray(rawMap)) {
      answers = {};
      for (const [k, v] of Object.entries(rawMap as Record<string, unknown>)) {
        if (typeof v === "string") answers[k] = v;
      }
    }
    const supplement =
      typeof record.supplement === "string" ? record.supplement : undefined;
    return { answers, supplement };
  } catch {
    return null;
  }
}

const STRUCTURED_EVIDENCE_KEYS = [
  "adult",
  "rental",
  "permission",
  "community",
  "safe",
  "rest",
  "space",
  "family",
  "home",
  "alone",
  "years",
  "budget",
  "reserve",
] as const;

function hasStructuredAnswers(answers: Record<string, string>): boolean {
  return STRUCTURED_EVIDENCE_KEYS.some((key) => typeof answers[key] === "string");
}

function extractQualityAnswersFromRecord(
  source: Record<string, string>,
): Record<string, string | undefined> | null {
  const extracted: Record<string, string | undefined> = {};
  let hasAnyKey = false;
  for (const key of QUALITY_ANSWER_KEYS) {
    const val = source[key];
    if (typeof val === "string") {
      extracted[key] = val;
      hasAnyKey = true;
    }
  }
  return hasAnyKey ? extracted : null;
}

export function extractQualityAnswers(
  rawAnswers: string | null | undefined,
): Record<string, string | undefined> | null {
  const payload = openApplicationPayload(rawAnswers);
  const source = payload?.answers;
  if (!source) return null;
  return extractQualityAnswersFromRecord(source);
}

export function assessStoredApplication(
  input: StoredApplicationInput,
): StoredApplicationAssessment {
  const payload = openApplicationPayload(input.answers);
  const rawAnswers = payload?.answers;
  const extracted = rawAnswers
    ? extractQualityAnswersFromRecord(rawAnswers)
    : null;
  if (!rawAnswers || !extracted) {
    const calibrated = calibrateStoredScore({
      suitabilityScore: input.suitabilityScore,
      scoreBreakdown: input.scoreBreakdown,
      flags: input.flags,
      qualityScore: null,
      credibility: UNAVAILABLE_QUALITY_ASSESSMENT.level,
    });
    return {
      ...calibrated,
      credibility: UNAVAILABLE_QUALITY_ASSESSMENT,
    };
  }

  if (input.pet && hasStructuredAnswers(rawAnswers)) {
    const credibility = assessResponseQuality(rawAnswers);
    const recomputed = scoreApplication(evidence(rawAnswers), input.pet);
    const storedCalibrated = calibrateStoredScore({
      suitabilityScore: input.suitabilityScore,
      scoreBreakdown: input.scoreBreakdown,
      flags: input.flags,
      qualityScore: credibility.qualityScore,
      credibility: credibility.level,
    });
    const hard = [...recomputed.hard];
    for (const flag of storedCalibrated.hard) {
      if (!hard.includes(flag)) hard.push(flag);
    }
    const soft = [...recomputed.soft];
    for (const flag of storedCalibrated.soft) {
      if (!soft.includes(flag)) soft.push(flag);
    }
    const hardCap = hard.length > 0 ? hardFlagScoreCap(hard.length) : null;
    const safetyCap =
      hardCap !== null && credibility.maxScore !== null
        ? Math.min(hardCap, credibility.maxScore)
        : (hardCap ?? credibility.maxScore);
    const combined = combineCompositeScore(
      recomputed.objectiveScore,
      credibility.qualityScore,
      safetyCap,
    );
    const total = Math.min(combined.total, storedCalibrated.rawTotal);
    return {
      total,
      rawTotal: storedCalibrated.rawTotal,
      objectiveScore: recomputed.objectiveScore,
      qualityScore: credibility.qualityScore,
      cap: safetyCap,
      capped: total < combined.weighted,
      breakdown: recomputed.breakdown,
      hard,
      soft,
      advice: applicationAdvice(
        total,
        hard,
        credibility.level,
        credibility.qualityScore,
      ),
      credibility,
    };
  }

  const credibility = assessResponseQuality(extracted);
  const calibrated = calibrateStoredScore({
    suitabilityScore: input.suitabilityScore,
    scoreBreakdown: input.scoreBreakdown,
    flags: input.flags,
    extraHard: credibility.hardFlags,
    maxScoreCap: credibility.maxScore,
    qualityScore: credibility.qualityScore,
    credibility: credibility.level,
  });

  return {
    ...calibrated,
    credibility,
  };
}
