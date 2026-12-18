import {
  assessResponseQuality,
  QUALITY_ANSWER_KEYS,
  UNAVAILABLE_QUALITY_ASSESSMENT,
  type ResponseQualityAssessment,
} from "../../lib/adoption/quality";
import {
  calibrateStoredScore,
  type CalibratedScore,
} from "../../lib/adoption/scoring";
import { open } from "./private-data";

export interface StoredApplicationAssessment extends CalibratedScore {
  credibility: ResponseQualityAssessment;
}

export interface StoredApplicationInput {
  suitabilityScore: number;
  scoreBreakdown?: Record<string, number> | string | null;
  flags?: { hard?: readonly string[]; soft?: readonly string[] } | string | null;
  answers?: string | null;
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

export function extractQualityAnswers(
  rawAnswers: string | null | undefined,
): Record<string, string | undefined> | null {
  const payload = openApplicationPayload(rawAnswers);
  const source = payload?.answers;
  if (!source) return null;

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

export function assessStoredApplication(
  input: StoredApplicationInput,
): StoredApplicationAssessment {
  const extracted = extractQualityAnswers(input.answers);
  if (!extracted) {
    const calibrated = calibrateStoredScore({
      suitabilityScore: input.suitabilityScore,
      scoreBreakdown: input.scoreBreakdown,
      flags: input.flags,
      credibility: UNAVAILABLE_QUALITY_ASSESSMENT.level,
    });
    return {
      ...calibrated,
      credibility: UNAVAILABLE_QUALITY_ASSESSMENT,
    };
  }

  const credibility = assessResponseQuality(extracted);
  const calibrated = calibrateStoredScore({
    suitabilityScore: input.suitabilityScore,
    scoreBreakdown: input.scoreBreakdown,
    flags: input.flags,
    extraHard: credibility.hardFlags,
    maxScoreCap: credibility.maxScore,
    credibility: credibility.level,
  });

  return {
    ...calibrated,
    credibility,
  };
}
