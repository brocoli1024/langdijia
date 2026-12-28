import type { Answers, Field } from "@/features/forms/fields";
import { lifestyleGroups } from "@/features/forms/lifestyle";

const lifestyleFields: Field[] = lifestyleGroups.flatMap((g) => g.fields);
const lifestyleFieldByKey = new Map<string, Field>(
  lifestyleFields.map((f) => [f.key, f]),
);
const validLifestyleKeys = new Set(lifestyleFields.map((f) => f.key));

export const MATCH_DRAFT_VERSION = 2;
export const MATCH_DRAFT_PREFIX = "pawmatch:match-draft:v2:";
const MATCH_DRAFT_MAX_AGE_MS = 30 * 24 * 60 * 60 * 1000;

export interface MatchDraft {
  version: number;
  userId: string;
  sourceKey: string;
  answers: Answers;
  ignorePreferences: boolean;
  step: number;
  updatedAt: number;
}

export type ReadMatchDraftResult =
  | { status: "none" }
  | { status: "ok"; draft: MatchDraft }
  | { status: "invalid" }
  | { status: "unavailable" };

/**
 * Removes deprecated or unknown keys (such as legacy `skill0`, which used to
 * represent grooming before being replaced by `careCheckup`).
 */
export function stripLegacyLifestyleKeys(input: Answers): Answers {
  const out: Answers = {};
  for (const [k, v] of Object.entries(input)) {
    if (validLifestyleKeys.has(k) && typeof v === "string") {
      out[k] = v;
    }
  }
  return out;
}

/**
 * Builds the canonical lifestyle questionnaire payload for submission so that
 * `"0"` answers, multi-select checkboxes (`"0"`/`"1"`), and unfilled or
 * deliberately cleared select fields (`""`) are preserved explicitly.
 */
export function buildLifestyleSubmission(input: Answers): Answers {
  const out: Answers = {};
  for (const field of lifestyleFields) {
    const raw = input[field.key];
    if (field.input === "checkbox") {
      out[field.key] = raw === "1" ? "1" : "0";
      continue;
    }
    if (typeof raw === "string") {
      out[field.key] = raw;
    } else if (field.values) {
      out[field.key] = "";
    }
  }
  return out;
}

export function parseLifestyleAnswers(raw: string | null | undefined): Answers {
  if (!raw) return {};
  try {
    const parsed: unknown = JSON.parse(raw);
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
      return {};
    }
    const clean: Answers = {};
    for (const [k, v] of Object.entries(parsed as Record<string, unknown>)) {
      if (validLifestyleKeys.has(k) && typeof v === "string") {
        clean[k] = v;
      }
    }
    return clean;
  } catch {
    return {};
  }
}

export function parseUseSaved(raw: string | null | undefined): boolean {
  if (!raw) return true;
  try {
    const parsed: unknown = JSON.parse(raw);
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
      return true;
    }
    return (parsed as { useSaved?: unknown }).useSaved !== false;
  } catch {
    return true;
  }
}

/**
 * Merges prefilled lifestyle answers without letting `shared` preferences
 * overwrite either a selected match record (`fromMatch`) or explicit fields
 * (including `"0"`, checkboxes, and `""`) in a saved questionnaire profile
 * (`previous`). Legacy `previous` records missing keys are backfilled from
 * `shared`.
 */
export function mergeInitialLifestyleAnswers(
  shared: Answers,
  previous?: Answers | null,
  fromMatch?: Answers | null,
): Answers {
  if (fromMatch !== null && fromMatch !== undefined) {
    return stripLegacyLifestyleKeys(fromMatch);
  }
  if (
    previous !== null &&
    previous !== undefined &&
    Object.keys(previous).length > 0
  ) {
    return {
      ...stripLegacyLifestyleKeys(shared),
      ...stripLegacyLifestyleKeys(previous),
    };
  }
  return stripLegacyLifestyleKeys(shared);
}

export function matchDraftKey(userId: string, sourceKey: string): string {
  return `${MATCH_DRAFT_PREFIX}${encodeURIComponent(userId)}:${encodeURIComponent(sourceKey)}`;
}

function isValidDraftFieldValue(field: Field, value: unknown): value is string {
  if (typeof value !== "string") return false;
  if (field.input === "checkbox") {
    return value === "0" || value === "1";
  }
  if (field.values) {
    if (value === "") return true;
    return /^\d+$/.test(value) && Number(value) < field.values.length;
  }
  return value.length <= 1500;
}

export function validateMatchDraft(
  raw: unknown,
  expectedUserId: string,
  expectedSourceKey: string,
  now = Date.now(),
): MatchDraft | null {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return null;
  const obj = raw as Record<string, unknown>;
  if (obj.version !== MATCH_DRAFT_VERSION) return null;
  if (obj.userId !== expectedUserId) return null;
  if (obj.sourceKey !== expectedSourceKey) return null;
  if (typeof obj.ignorePreferences !== "boolean") return null;
  if (
    typeof obj.step !== "number" ||
    !Number.isInteger(obj.step) ||
    obj.step < 0 ||
    obj.step >= lifestyleGroups.length
  ) {
    return null;
  }
  if (
    typeof obj.updatedAt !== "number" ||
    !Number.isFinite(obj.updatedAt) ||
    obj.updatedAt <= 0 ||
    now - obj.updatedAt > MATCH_DRAFT_MAX_AGE_MS ||
    obj.updatedAt > now + 60_000
  ) {
    return null;
  }
  if (!obj.answers || typeof obj.answers !== "object" || Array.isArray(obj.answers)) {
    return null;
  }
  const answers: Answers = {};
  for (const [k, v] of Object.entries(obj.answers as Record<string, unknown>)) {
    const field = lifestyleFieldByKey.get(k);
    if (!field) return null;
    if (!isValidDraftFieldValue(field, v)) return null;
    answers[k] = v;
  }
  return {
    version: MATCH_DRAFT_VERSION,
    userId: expectedUserId,
    sourceKey: expectedSourceKey,
    answers,
    ignorePreferences: obj.ignorePreferences,
    step: obj.step,
    updatedAt: obj.updatedAt,
  };
}

interface StorageLike {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem(key: string): void;
}

export function readMatchDraft(
  storage: StorageLike | null | undefined,
  userId: string,
  sourceKey: string,
  now = Date.now(),
): ReadMatchDraftResult {
  if (!storage) return { status: "unavailable" };
  const key = matchDraftKey(userId, sourceKey);
  let rawText: string | null;
  try {
    rawText = storage.getItem(key);
  } catch {
    return { status: "unavailable" };
  }
  if (rawText === null) return { status: "none" };
  try {
    const parsed: unknown = JSON.parse(rawText);
    const validated = validateMatchDraft(parsed, userId, sourceKey, now);
    if (!validated) {
      try {
        storage.removeItem(key);
      } catch {
        // Ignore removal failure when storage rejects writes.
      }
      return { status: "invalid" };
    }
    return { status: "ok", draft: validated };
  } catch {
    try {
      storage.removeItem(key);
    } catch {
      // Ignore removal failure when storage rejects writes.
    }
    return { status: "invalid" };
  }
}

export function writeMatchDraft(
  storage: StorageLike | null | undefined,
  draft: MatchDraft,
): boolean {
  if (!storage) return false;
  const key = matchDraftKey(draft.userId, draft.sourceKey);
  try {
    storage.setItem(key, JSON.stringify(draft));
    return true;
  } catch {
    return false;
  }
}

export function clearMatchDraft(
  storage: StorageLike | null | undefined,
  userId: string,
  sourceKey: string,
): boolean {
  if (!storage) return false;
  const key = matchDraftKey(userId, sourceKey);
  try {
    storage.removeItem(key);
    return true;
  } catch {
    return false;
  }
}
