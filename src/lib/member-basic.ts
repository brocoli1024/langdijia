import { minimumPeople } from "@/features/forms/validation";
import { z } from "zod";
import { applicationGroups, type Pair } from "@/features/forms/fields";
import twDistrictsData from "./tw-districts.json";

export const TW_DISTRICTS: Readonly<Record<string, readonly string[]>> =
  twDistrictsData;
export const TW_CITIES: readonly string[] = Object.keys(TW_DISTRICTS);

function normalizeTwName(value: string): string {
  return value.trim().replaceAll("臺", "台");
}

export function resolveTwCity(raw: string | undefined): string {
  if (!raw) return "";
  const trimmed = raw.trim();
  if (!trimmed) return "";
  if (Object.hasOwn(TW_DISTRICTS, trimmed)) return trimmed;
  const target = normalizeTwName(trimmed);
  return TW_CITIES.find((city) => normalizeTwName(city) === target) ?? "";
}

export function resolveTwDistrict(
  cityRaw: string | undefined,
  districtRaw: string | undefined,
): string {
  const city = resolveTwCity(cityRaw);
  if (!city || !districtRaw) return "";
  const trimmed = districtRaw.trim();
  if (!trimmed) return "";
  const list = TW_DISTRICTS[city] ?? [];
  if (list.includes(trimmed)) return trimmed;
  const target = normalizeTwName(trimmed);
  return list.find((d) => normalizeTwName(d) === target) ?? "";
}

export const PET_SPECIES_OPTIONS = [
  { key: "dog", label: ["狗", "Dog"] as Pair },
  { key: "cat", label: ["貓", "Cat"] as Pair },
  { key: "rabbit", label: ["兔", "Rabbit"] as Pair },
  { key: "bird", label: ["鳥", "Bird"] as Pair },
  { key: "small", label: ["鼠類／小動物", "Small mammal"] as Pair },
  { key: "other", label: ["其他", "Other"] as Pair },
] as const;

export type PetSpeciesKey = (typeof PET_SPECIES_OPTIONS)[number]["key"];

export const PET_VACCINE_OPTIONS = [
  { key: "complete", label: ["已完成", "Up to date"] as Pair },
  { key: "partial", label: ["部分完成", "Partially vaccinated"] as Pair },
  { key: "none", label: ["未施打", "Not vaccinated"] as Pair },
  { key: "unknown", label: ["未知", "Unknown"] as Pair },
  { key: "na", label: ["不適用", "Not applicable"] as Pair },
] as const;

export type PetVaccineKey = (typeof PET_VACCINE_OPTIONS)[number]["key"];

export const PET_NEUTER_OPTIONS = [
  { key: "yes", label: ["已絕育", "Neutered"] as Pair },
  { key: "partial", label: ["部分已絕育", "Partially neutered"] as Pair },
  { key: "no", label: ["未絕育", "Not neutered"] as Pair },
  { key: "unknown", label: ["未知", "Unknown"] as Pair },
  { key: "na", label: ["不適用", "Not applicable"] as Pair },
] as const;

export type PetNeuterKey = (typeof PET_NEUTER_OPTIONS)[number]["key"];

export const PET_COHABITATION_OPTIONS = [
  { key: "good", label: ["曾與其他寵物穩定共處", "Lived peacefully with other pets"] as Pair },
  { key: "adjusting", label: ["曾磨合或需分開隔離", "Needed separation or adjustment"] as Pair },
  { key: "none", label: ["尚未有共處經驗", "No prior cohabitation experience"] as Pair },
  { key: "unknown", label: ["不確定", "Unknown"] as Pair },
] as const;

export type PetCohabitationKey =
  (typeof PET_COHABITATION_OPTIONS)[number]["key"];

export const PET_COUNT_OPTIONS: readonly string[] = Array.from(
  { length: 100 },
  (_, i) => String(i),
);

const PET_SPECIES_BY_KEY = new Map<string, Pair>(
  PET_SPECIES_OPTIONS.map((o) => [o.key, o.label]),
);
const PET_SPECIES_BY_ZH = new Map<string, PetSpeciesKey>(
  PET_SPECIES_OPTIONS.map((o) => [o.label[0], o.key]),
);
const PET_VACCINE_BY_KEY = new Map<string, Pair>(
  PET_VACCINE_OPTIONS.map((o) => [o.key, o.label]),
);
const PET_VACCINE_BY_ZH = new Map<string, PetVaccineKey>(
  PET_VACCINE_OPTIONS.map((o) => [o.label[0], o.key]),
);
const PET_NEUTER_BY_KEY = new Map<string, Pair>(
  PET_NEUTER_OPTIONS.map((o) => [o.key, o.label]),
);
const PET_NEUTER_BY_ZH = new Map<string, PetNeuterKey>(
  PET_NEUTER_OPTIONS.map((o) => [o.label[0], o.key]),
);
const PET_COHABITATION_BY_KEY = new Map<string, Pair>(
  PET_COHABITATION_OPTIONS.map((o) => [o.key, o.label]),
);
const PET_COHABITATION_BY_ZH = new Map<string, PetCohabitationKey>(
  PET_COHABITATION_OPTIONS.map((o) => [o.label[0], o.key]),
);

function isPetSpeciesKey(value: string): value is PetSpeciesKey {
  return PET_SPECIES_BY_KEY.has(value);
}

function isPetVaccineKey(value: string | undefined): value is PetVaccineKey {
  return typeof value === "string" && PET_VACCINE_BY_KEY.has(value);
}

function isPetNeuterKey(value: string | undefined): value is PetNeuterKey {
  return typeof value === "string" && PET_NEUTER_BY_KEY.has(value);
}

export function isPetCohabitationKey(
  value: string | undefined,
): value is PetCohabitationKey {
  return typeof value === "string" && PET_COHABITATION_BY_KEY.has(value);
}

export function parsePetSpeciesInput(
  raw: string | undefined,
): PetSpeciesKey[] | null {
  if (!raw) return [];
  const parts = raw
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean);
  const seen = new Set<PetSpeciesKey>();
  for (const part of parts) {
    if (!isPetSpeciesKey(part)) return null;
    seen.add(part);
  }
  return PET_SPECIES_OPTIONS.map((o) => o.key).filter((k) => seen.has(k));
}

export const MAX_PETS_LENGTH = 120;

export function formatPetsSummary(input: {
  count: string;
  species: readonly PetSpeciesKey[];
  vaccine: PetVaccineKey;
  neuter: PetNeuterKey;
  cohabitation?: PetCohabitationKey | "";
  legacyNote?: string;
}): string {
  const speciesZh = input.species
    .map((k) => PET_SPECIES_BY_KEY.get(k)?.[0] ?? "")
    .filter(Boolean)
    .join("、");
  const vaccineZh = PET_VACCINE_BY_KEY.get(input.vaccine)?.[0] ?? "";
  const neuterZh = PET_NEUTER_BY_KEY.get(input.neuter)?.[0] ?? "";
  const cohabZh =
    input.cohabitation && isPetCohabitationKey(input.cohabitation)
      ? PET_COHABITATION_BY_KEY.get(input.cohabitation)?.[0] ?? ""
      : "";
  const parts = [
    `${Number(input.count)} 隻`,
    speciesZh,
    `疫苗：${vaccineZh}`,
    `絕育：${neuterZh}`,
  ];
  if (cohabZh) parts.push(`共處：${cohabZh}`);
  const note = input.legacyNote?.trim() ?? "";
  if (note) parts.push(`備註：${note}`);
  return parts.join("｜");
}

export interface ParsedPetsState {
  hasPets: "" | "no" | "yes";
  count: string;
  species: PetSpeciesKey[];
  vaccine: "" | PetVaccineKey;
  neuter: "" | PetNeuterKey;
  cohabitation?: "" | PetCohabitationKey;
  legacyNote: string;
}

const STRUCTURED_PETS_RE =
  /^([1-9]\d?)\s*隻｜([^｜]+)｜疫苗：([^｜]+)｜絕育：([^｜]+)(?:｜共處：([^｜]+))?(?:｜備註：([\s\S]*))?$/;

export function parsePetsSummary(raw: string | undefined): ParsedPetsState {
  const trimmed = raw?.trim() ?? "";
  if (!trimmed) {
    return {
      hasPets: "",
      count: "",
      species: [],
      vaccine: "",
      neuter: "",
      legacyNote: "",
    };
  }
  if (/^(無|沒有|none|no|0)$/i.test(trimmed)) {
    return {
      hasPets: "no",
      count: "",
      species: [],
      vaccine: "",
      neuter: "",
      legacyNote: "",
    };
  }
  const match = STRUCTURED_PETS_RE.exec(trimmed);
  if (match) {
    const [, count, speciesPart, vaccinePart, neuterPart, cohabPart, notePart] =
      match;
    const speciesKeys = speciesPart
      .split("、")
      .map((item) => PET_SPECIES_BY_ZH.get(item.trim()))
      .filter((k): k is PetSpeciesKey => k !== undefined);
    const vaccine = PET_VACCINE_BY_ZH.get(vaccinePart.trim());
    const neuter = PET_NEUTER_BY_ZH.get(neuterPart.trim());
    const cohabitation = cohabPart
      ? PET_COHABITATION_BY_ZH.get(cohabPart.trim())
      : undefined;
    if (
      speciesKeys.length > 0 &&
      speciesKeys.length === speciesPart.split("、").length &&
      vaccine &&
      neuter &&
      (!cohabPart || cohabitation !== undefined)
    ) {
      return {
        hasPets: "yes",
        count,
        species: PET_SPECIES_OPTIONS.map((o) => o.key).filter((k) =>
          speciesKeys.includes(k),
        ),
        vaccine,
        neuter,
        ...(cohabitation ? { cohabitation } : {}),
        legacyNote: notePart?.trim() ?? "",
      };
    }
  }
  return {
    hasPets: "yes",
    count: "",
    species: [],
    vaccine: "",
    neuter: "",
    legacyNote: trimmed,
  };
}

export const basicFields = applicationGroups
  .flatMap((g) => g.fields)
  .filter((f) =>
    "age phone city district people child elder homeType years pets"
      .split(" ")
      .includes(f.key),
  );

const fieldByKey = new Map(basicFields.map((f) => [f.key, f]));

function selectSchema(key: string) {
  const values = fieldByKey.get(key)?.values ?? [];
  return z.string().refine((v) => values.some((_, i) => String(i) === v));
}

export interface BasicData {
  age: string;
  phone: string;
  city: string;
  district: string;
  people: string;
  child: string;
  elder: string;
  homeType: string;
  years: string;
  pets: string;
}

const basicInputSchema = z.object({
  age: selectSchema("age"),
  phone: z
    .string()
    .regex(/^[+0-9() -]{6,24}$/)
    .refine((s) => s.replace(/\D/g, "").length >= 6),
  city: z.string().trim().min(1).max(20),
  district: z.string().trim().min(1).max(20),
  people: z
    .string()
    .regex(/^\d{1,3}$/)
    .refine((v) => +v <= 100 && +v >= 1),
  child: selectSchema("child"),
  elder: selectSchema("elder"),
  homeType: selectSchema("homeType"),
  years: z
    .string()
    .regex(/^\d{1,3}$/)
    .refine((v) => +v <= 100 && +v >= 0),
  pets: z.string().trim().max(MAX_PETS_LENGTH).optional(),
  petsHas: z.string().optional(),
  petsCount: z.string().optional(),
  petsSpecies: z.string().optional(),
  petsVaccine: z.string().optional(),
  petsNeuter: z.string().optional(),
  petsCohabitation: z.string().optional(),
  petsLegacy: z.string().max(MAX_PETS_LENGTH).optional(),
});

export const basicSchema = basicInputSchema
  .superRefine((a, ctx) => {
    if (Number(a.people) < minimumPeople(a)) {
      ctx.addIssue({
        code: "custom",
        path: ["people"],
        message: "household",
      });
    }

    const canonicalCity = resolveTwCity(a.city);
    if (!canonicalCity) {
      ctx.addIssue({
        code: "custom",
        path: ["city"],
        message: "city",
      });
    } else if (!resolveTwDistrict(canonicalCity, a.district)) {
      ctx.addIssue({
        code: "custom",
        path: ["district"],
        message: "district",
      });
    }

    const hasCountDropdown = a.petsCount !== undefined && a.petsCount.trim() !== "";
    const effectivePetsHas =
      a.petsHas !== undefined
        ? a.petsHas
        : hasCountDropdown
          ? a.petsCount!.trim() === "0"
            ? "no"
            : "yes"
          : undefined;

    if (effectivePetsHas !== undefined) {
      if (effectivePetsHas === "no") {
        if (hasCountDropdown && a.petsCount!.trim() !== "0") {
          ctx.addIssue({
            code: "custom",
            path: ["petsCount"],
            message: "petsCount",
          });
        }
        return;
      }
      if (effectivePetsHas === "yes") {
        let structuredValid = true;
        if (!a.petsCount || !/^[1-9]\d?$/.test(a.petsCount.trim())) {
          structuredValid = false;
          ctx.addIssue({
            code: "custom",
            path: ["petsCount"],
            message: "petsCount",
          });
        }
        const species = parsePetSpeciesInput(a.petsSpecies);
        if (!species || species.length === 0) {
          structuredValid = false;
          ctx.addIssue({
            code: "custom",
            path: ["petsSpecies"],
            message: "petsSpecies",
          });
        }
        if (!isPetVaccineKey(a.petsVaccine)) {
          structuredValid = false;
          ctx.addIssue({
            code: "custom",
            path: ["petsVaccine"],
            message: "petsVaccine",
          });
        }
        if (!isPetNeuterKey(a.petsNeuter)) {
          structuredValid = false;
          ctx.addIssue({
            code: "custom",
            path: ["petsNeuter"],
            message: "petsNeuter",
          });
        }
        if (!isPetCohabitationKey(a.petsCohabitation)) {
          structuredValid = false;
          ctx.addIssue({
            code: "custom",
            path: ["petsCohabitation"],
            message: "petsCohabitation",
          });
        }
        if (structuredValid && species) {
          const summary = formatPetsSummary({
            count: a.petsCount!.trim(),
            species,
            vaccine: a.petsVaccine as PetVaccineKey,
            neuter: a.petsNeuter as PetNeuterKey,
            ...(a.petsCohabitation && isPetCohabitationKey(a.petsCohabitation)
              ? { cohabitation: a.petsCohabitation }
              : {}),
            legacyNote: a.petsLegacy,
          });
          if (summary.length > MAX_PETS_LENGTH) {
            ctx.addIssue({
              code: "custom",
              path: ["petsLegacy"],
              message: "petsLength",
            });
          }
        }
        return;
      }
      ctx.addIssue({
        code: "custom",
        path: ["petsHas"],
        message: "petsHas",
      });
    } else if (!a.pets || a.pets.length === 0 || a.pets.length > MAX_PETS_LENGTH) {
      ctx.addIssue({
        code: "custom",
        path: ["pets"],
        message: "pets",
      });
    }
  })
  .transform((a): BasicData => {
    const city = resolveTwCity(a.city);
    const district = resolveTwDistrict(city, a.district);
    const hasCountDropdown = a.petsCount !== undefined && a.petsCount.trim() !== "";
    const effectivePetsHas =
      a.petsHas !== undefined
        ? a.petsHas
        : hasCountDropdown
          ? a.petsCount!.trim() === "0"
            ? "no"
            : "yes"
          : undefined;
    let pets: string;
    if (effectivePetsHas === "no") {
      pets = "無";
    } else if (effectivePetsHas === "yes") {
      const species = parsePetSpeciesInput(a.petsSpecies) ?? [];
      pets = formatPetsSummary({
        count: a.petsCount!.trim(),
        species,
        vaccine: a.petsVaccine as PetVaccineKey,
        neuter: a.petsNeuter as PetNeuterKey,
        ...(a.petsCohabitation && isPetCohabitationKey(a.petsCohabitation)
          ? { cohabitation: a.petsCohabitation }
          : {}),
        legacyNote: a.petsLegacy,
      });
    } else {
      pets = a.pets!;
    }
    return {
      age: a.age,
      phone: a.phone,
      city,
      district,
      people: a.people,
      child: a.child,
      elder: a.elder,
      homeType: a.homeType,
      years: a.years,
      pets,
    };
  });
