import type { Pet } from "@prisma/client";
import { lifestyleGroups } from "@/features/forms/lifestyle";
import { select } from "@/features/forms/fields";
export type Options = Record<string, string>;
export const quick = {
  species: ["CAT", "DOG"],
  city: [],
  age: ["baby", "young", "adult", "senior"],
  size: ["S", "M", "L"],
  sex: ["M", "F"],
};
export const flags = ["cross", "excludeCare", "fixed", "children", "animals"];
export const life = [
  ...lifestyleGroups
    .flatMap((g) => g.fields)
    .filter((f) =>
      "type area experience hours play money kids other trips independent quiet shed noise"
        .split(" ")
        .includes(f.key),
    ),
  select("companionship", "每日可專心陪伴的時間", "Daily time together", [
    ["不到 1 小時", "Under an hour"],
    ["1–3 小時", "1–3 hours"],
    ["超過 3 小時", "Over 3 hours"],
  ]),
  select("activity", "偏好活動量", "Preferred energy", [
    ["低", "Low"],
    ["中", "Medium"],
    ["高", "High"],
  ]),
];
export function valid(o: Options) {
  return (
    !!o &&
    typeof o === "object" &&
    !Array.isArray(o) &&
    Object.entries(o).every(([k, v]) => {
      if (typeof v !== "string") return false;
      if (k === "city") return /^[\p{L} .-]{1,24}$/u.test(v);
      if (Object.hasOwn(quick, k))
        return (quick[k as keyof typeof quick] as string[]).includes(v);
      if (flags.includes(k)) return v === "1";
      return life.some(
        (f) => f.key === k && f.values?.some((_, i) => String(i) === v),
      );
    })
  );
}
type P = Pick<
  Pet,
  | "species"
  | "sex"
  | "size"
  | "ageMonths"
  | "specialNeeds"
  | "neutered"
  | "childFit"
  | "petFit"
  | "energy"
  | "noise"
  | "independence"
  | "friendliness"
  | "grooming"
  | "trainability"
> & { shelter: { city: string } };
export const sameCity = (a: string, b: string) =>
  a.replace("臺", "台") === b.replace("臺", "台");
export function allowed(p: P, o: Options) {
  const age =
    p.ageMonths < 0
      ? "unknown"
      : p.ageMonths < 6
        ? "baby"
        : p.ageMonths < 24
          ? "young"
          : p.ageMonths < 84
            ? "adult"
            : "senior";
  return (
    (!o.species || o.species === p.species) &&
    (!o.sex || o.sex === p.sex) &&
    (!o.size || o.size === p.size) &&
    (!o.age || o.age === age) &&
    (!o.city || !!o.cross || sameCity(o.city, p.shelter.city)) &&
    (!o.fixed || p.neutered) &&
    (!o.excludeCare || !p.specialNeeds) &&
    (!o.children || p.childFit === true) &&
    (!o.animals || p.petFit === true)
  );
}
// Bounded adjustment within the existing recommendation batch. Missing answers are neutral.
export function bonus(p: P, o: Options) {
  const signals: number[] = [];
  if (o.cross && o.city) signals.push(Number(sameCity(o.city, p.shelter.city)));
  if (o.activity)
    signals.push(1 - Math.abs(p.energy - (1 + 2 * Number(o.activity))) / 4);
  if (o.play)
    signals.push(1 - Math.max(0, p.energy - 1 - 2 * Number(o.play)) / 4);
  if (
    o.companionship === "0" ||
    o.hours === "0" ||
    o.trips === "2" ||
    o.independent === "1"
  )
    signals.push(p.independence / 5);
  if (o.quiet === "1" || Number(o.noise) < 2) signals.push((5 - p.noise) / 4);
  if (Number(o.shed) < 2 || o.money === "1") signals.push((5 - p.grooming) / 4);
  if (o.experience === "0") signals.push(p.trainability / 5);
  if (o.area === "0") signals.push(Number(p.size !== "L"));
  if (o.kids === "1") signals.push(Number(p.childFit === true));
  if (o.other === "1") signals.push(Number(p.petFit === true));
  return signals.length
    ? (0.12 * signals.reduce((a, b) => a + b, 0)) / signals.length
    : 0;
}
