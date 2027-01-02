import type { Answers } from "../../features/forms/fields";
import type { DimensionId } from "./dimensions";

export type OrdinalLifestyleKey =
  | "hours"
  | "trips"
  | "exercise"
  | "play"
  | "area"
  | "groom"
  | "patience"
  | "noise"
  | "shed"
  | "money"
  | "allergy";

export interface OrdinalLifestyleSpec {
  key: OrdinalLifestyleKey;
  axis: DimensionId;
  /**
   * Values strictly ordered from strictest / lowest capability (index 0)
   * to most capable / highest tolerance (last index).
   * For `trips` and `allergy`, the option indices run in reverse order.
   * For `money`, option `"0"` ("規劃中" / "Undecided") is treated as unknown.
   */
  orderedValues: readonly string[];
  /** Raw option values treated as unknown/unanswered rather than ordered extremes. */
  unknownValues?: readonly string[];
  /** True when higher raw option index means stricter/higher risk (e.g. trips, allergy). */
  reversed: boolean;
}

export const ORDINAL_LIFESTYLE_SPECS: readonly OrdinalLifestyleSpec[] = [
  {
    key: "hours",
    axis: "routine",
    orderedValues: ["0", "1", "2"],
    reversed: false,
  },
  {
    key: "trips",
    axis: "routine",
    orderedValues: ["2", "1", "0"],
    reversed: true,
  },
  {
    key: "exercise",
    axis: "activity",
    orderedValues: ["0", "1", "2"],
    reversed: false,
  },
  {
    key: "play",
    axis: "activity",
    orderedValues: ["0", "1", "2"],
    reversed: false,
  },
  {
    key: "area",
    axis: "activity",
    orderedValues: ["0", "1", "2"],
    reversed: false,
  },
  {
    key: "groom",
    axis: "care",
    orderedValues: ["0", "1", "2"],
    reversed: false,
  },
  {
    key: "patience",
    axis: "care",
    orderedValues: ["0", "1", "2", "3", "4"],
    reversed: false,
  },
  {
    key: "noise",
    axis: "noise",
    orderedValues: ["0", "1", "2", "3", "4"],
    reversed: false,
  },
  {
    key: "shed",
    axis: "care",
    orderedValues: ["0", "1", "2", "3", "4"],
    reversed: false,
  },
  {
    key: "money",
    axis: "care",
    orderedValues: ["1", "2"],
    unknownValues: ["0"],
    reversed: false,
  },
  {
    key: "allergy",
    axis: "care",
    orderedValues: ["2", "1", "0"],
    reversed: true,
  },
] as const;

export const ORDINAL_SPEC_BY_KEY: Readonly<
  Record<OrdinalLifestyleKey, OrdinalLifestyleSpec>
> = Object.fromEntries(
  ORDINAL_LIFESTYLE_SPECS.map((spec) => [spec.key, spec]),
) as Record<OrdinalLifestyleKey, OrdinalLifestyleSpec>;

export interface AdjacentOrdinalPair {
  key: OrdinalLifestyleKey;
  axis: DimensionId;
  /** Stricter / lower capability raw answer value. */
  stricter: string;
  /** Looser / higher capability raw answer value. */
  looser: string;
}

/**
 * Returns every adjacent pair ordered from stricter/lower capability to
 * looser/higher capability (so `score(stricter) <= score(looser)`).
 */
export function getAdjacentOrdinalPairs(
  key?: OrdinalLifestyleKey,
): AdjacentOrdinalPair[] {
  const specs = key ? [ORDINAL_SPEC_BY_KEY[key]] : ORDINAL_LIFESTYLE_SPECS;
  const pairs: AdjacentOrdinalPair[] = [];
  for (const spec of specs) {
    for (let i = 0; i < spec.orderedValues.length - 1; i++) {
      pairs.push({
        key: spec.key,
        axis: spec.axis,
        stricter: spec.orderedValues[i],
        looser: spec.orderedValues[i + 1],
      });
    }
  }
  return pairs;
}

/**
 * Returns `1` (under NT$3,000), `2` (over NT$3,000), or `undefined` when
 * unanswered or set to `"0"` ("規劃中" / "Undecided").
 */
export function readExplicitMoneyIndex(answers: Answers): 1 | 2 | undefined {
  const raw = answers.money;
  if (raw === "1") return 1;
  if (raw === "2") return 2;
  return undefined;
}

/**
 * Converts a monotone integer ceiling `rawHi` into a strictly non-overlapping
 * 2-score pair `[hi, hi - 1]` so that for any two distinct integer levels
 * `a < b` (with `a >= 1`), `max(options(a)) = a <= b - 1 = min(options(b))`.
 * Values `<= 1` collapse to the canonical `[1, 0]` floor.
 */
export function toSpreadOneRange(rawHi: number): {
  hi: number;
  lo: number;
  floored: boolean;
} {
  if (rawHi <= 1) {
    return { hi: 1, lo: 0, floored: true };
  }
  const hi = Math.min(20, Math.round(rawHi));
  return { hi, lo: hi - 1, floored: false };
}

/**
 * Checks whether an axis's option interval `[min, max]` satisfies strict
 * worst-case AI monotonicity: `max(stricterScores) <= min(looserScores)`.
 */
export function satisfiesWorstCaseMonotonicity(
  stricterScores: readonly number[],
  looserScores: readonly number[],
): boolean {
  if (stricterScores.length === 0 || looserScores.length === 0) return false;
  return Math.max(...stricterScores) <= Math.min(...looserScores);
}
