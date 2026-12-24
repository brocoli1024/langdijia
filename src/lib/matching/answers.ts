import type { Answers } from "@/features/forms/fields";
import { lifestyleGroups } from "@/features/forms/lifestyle";

const validLifestyleKeys = new Set(
  lifestyleGroups.flatMap((g) => g.fields.map((f) => f.key)),
);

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
 * overwrite either a selected match record (`fromMatch`) or an existing saved
 * questionnaire profile (`previous`).
 */
export function mergeInitialLifestyleAnswers(
  shared: Answers,
  previous?: Answers | null,
  fromMatch?: Answers | null,
): Answers {
  if (fromMatch) {
    return stripLegacyLifestyleKeys(fromMatch);
  }
  if (previous && Object.keys(previous).length > 0) {
    return {
      ...stripLegacyLifestyleKeys(shared),
      ...stripLegacyLifestyleKeys(previous),
    };
  }
  return stripLegacyLifestyleKeys(shared);
}
