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
  abandoned: boolean;
  continuity: boolean;
  budget: boolean;
  reserve: boolean;
}
export interface Animal {
  size: string;
  energy: number;
  independence: number;
  ageMonths: number;
  specialNeeds: string | boolean | null;
}
export function scoreApplication(a: Evidence, p: Animal) {
  const highEnergyDog = p.size === "L" && p.energy >= 4;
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
    companionship:
      (a.alone <= (p.ageMonths < 12 ? 4 : 6 + p.independence) ? 9 : 0) +
      (a.home >= (p.independence >= 4 ? 4 : 6) ? 6 : 0),
    welfare: Math.round((15 * Math.max(0, Math.min(7, a.commitments))) / 7),
    continuity:
      (a.years > 0 ? 2 : 0) + (!a.abandoned ? 4 : 0) + (a.continuity ? 4 : 0),
    preparation: (a.budget ? 5 : 0) + (a.reserve ? 5 : 0),
  };
  const hard = [
    !a.adult && "age",
    a.rental && !a.permission && "permission",
    !a.family && "family",
    a.commitments < 7 && "commitments",
    a.abandoned && "history",
    a.severeAllergy && "allergy",
  ].filter((x): x is string => !!x);
  const soft = [
    a.alone > 10 && "alone",
    !a.safe && "safety",
    a.child && highEnergyDog && "children",
    a.years === 0 && !!p.specialNeeds && "experience",
  ].filter((x): x is string => !!x);
  const total = Object.values(breakdown).reduce((x, y) => x + y, 0);
  return {
    total,
    breakdown,
    hard,
    soft,
    advice: total >= 80 ? "approve" : total >= 60 ? "visit" : "discuss",
  };
}
