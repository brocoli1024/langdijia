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
  continuity: boolean;
  budget: boolean;
  reserve: boolean | number;
}
export interface Animal {
  size: string;
  energy: number;
  independence: number;
  ageMonths: number;
  specialNeeds: string | boolean | null;
}
export type Advice = "approve" | "visit" | "discuss";
export function applicationAdvice(
  total: number,
  hard: readonly string[] = [],
): Advice {
  if (hard.length > 0) return total >= 60 ? "visit" : "discuss";
  return total >= 80 ? "approve" : total >= 60 ? "visit" : "discuss";
}
function capBreakdown<T extends Record<string, number>>(
  breakdown: T,
  cap: number,
): T {
  const entries = Object.entries(breakdown) as [keyof T, number][];
  const sum = entries.reduce((acc, [, v]) => acc + v, 0);
  if (sum <= cap || sum <= 0) return breakdown;
  const ratio = cap / sum;
  const scaled = entries.map(([k, v]) => {
    const exact = v * ratio;
    const floored = Math.floor(exact);
    return { k, floored, frac: exact - floored, orig: v };
  });
  let rem = cap - scaled.reduce((acc, item) => acc + item.floored, 0);
  for (const item of [...scaled].sort((a, b) => b.frac - a.frac)) {
    if (rem <= 0) break;
    if (item.floored < item.orig) {
      item.floored += 1;
      rem -= 1;
    }
  }
  return Object.fromEntries(scaled.map((item) => [item.k, item.floored])) as T;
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
  const rawBreakdown = {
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
    continuity: (a.years > 0 ? 2 : 0) + (a.continuity ? 8 : 0),
    preparation: (a.budget ? 5 : 0) + reservePoints,
  };
  const hard = [
    !a.adult && "age",
    a.rental && !a.permission && "permission",
    !a.family && "family",
    a.commitments < 7 && "commitments",
    a.severeAllergy && "allergy",
    !a.continuity && "future",
    contradictoryHours && "schedule",
  ].filter((x): x is string => !!x);
  const soft = [
    a.alone > 10 && "alone",
    !a.safe && "safety",
    a.child && highEnergyDog && "children",
    a.years === 0 && !!p.specialNeeds && "experience",
  ].filter((x): x is string => !!x);
  const breakdown =
    hard.length > 0
      ? capBreakdown(rawBreakdown, Math.max(0, 79 - 4 * hard.length))
      : rawBreakdown;
  const total = Object.values(breakdown).reduce((x, y) => x + y, 0);
  return {
    total,
    breakdown,
    hard,
    soft,
    advice: applicationAdvice(total, hard),
  };
}
