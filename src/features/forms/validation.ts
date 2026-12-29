import { z } from "zod";
import { applicationGroups, type Answers, type Group } from "./fields";
import { lifestyleGroups, requiredLifestyleKeys } from "./lifestyle";
import {
  formatPetsSummary,
  isPetCohabitationKey,
  parsePetsSummary,
  parsePetSpeciesInput,
  PET_NEUTER_OPTIONS,
  PET_VACCINE_OPTIONS,
  type PetCohabitationKey,
  type PetNeuterKey,
  type PetVaccineKey,
} from "../../lib/member-basic";

function isValidVaccineKey(value: string): value is PetVaccineKey {
  return PET_VACCINE_OPTIONS.some((o) => o.key === value);
}

function isValidNeuterKey(value: string): value is PetNeuterKey {
  return PET_NEUTER_OPTIONS.some((o) => o.key === value);
}

function schema(
  groups: Group[],
  requiredKeys?: ReadonlySet<string>,
  optionalKeys?: ReadonlySet<string>,
) {
  const shape: Record<string, z.ZodType<string | undefined>> = {};
  for (const f of groups.flatMap((g) => g.fields)) {
    let s: z.ZodType<string>;
    if (f.values)
      s = z
        .string()
        .refine((x) => /^\d+$/.test(x) && Number(x) < f.values!.length);
    else if (f.input === "checkbox")
      s = z.enum(f.optional ? ["0", "1"] : ["1"]);
    else if (f.input === "number")
      s = z
        .string()
        .regex(/^\d{1,3}$/)
        .refine(
          (x) =>
            Number(x) >= (f.key === "people" ? 1 : 0) &&
            Number(x) <= (["home", "alone"].includes(f.key) ? 24 : 100),
        );
    else if (f.input === "email") s = z.email().max(254);
    else if (f.input === "tel")
      s = z
        .string()
        .trim()
        .regex(/^[+\d() -]{6,24}$/);
    else
      s = z
        .string()
        .trim()
        .min(1)
        .max(f.input === "textarea" ? 1500 : 120);
    const required = requiredKeys
      ? requiredKeys.has(f.key)
      : optionalKeys?.has(f.key)
        ? false
        : !f.optional;
    shape[f.key] = required
      ? s
      : f.values
        ? z.union([s, z.literal("")]).optional()
        : optionalKeys?.has(f.key)
          ? z.union([s, z.literal("")]).optional()
          : s.optional();
  }
  return z.object(shape).strict();
}

/**
 * Derives the canonical `pets` summary strictly from structured fields and an
 * optional server-persisted legacy `pets` value (never trusting a client-edited
 * summary).
 */
export function deriveApplicationPets(
  answers: Record<string, string | undefined>,
  serverLegacyPets?: string,
  options?: { preserveLegacyWhenNoCount?: boolean },
): Record<string, string | undefined> {
  const next: Record<string, string | undefined> = { ...answers };
  const rawCount = answers.petsCount?.trim() ?? "";
  const legacyNote = parsePetsSummary(serverLegacyPets).legacyNote;

  if (rawCount === "0") {
    delete next.petsSpecies;
    delete next.petsVaccine;
    delete next.petsNeuter;
    delete next.petsCohabitation;
    next.pets = "無";
    return next;
  }

  if (/^[1-9]\d?$/.test(rawCount)) {
    const species = parsePetSpeciesInput(answers.petsSpecies);
    const vaccine = answers.petsVaccine?.trim() ?? "";
    const neuter = answers.petsNeuter?.trim() ?? "";
    const cohabitation = answers.petsCohabitation?.trim() ?? "";
    if (
      species &&
      species.length > 0 &&
      isValidVaccineKey(vaccine) &&
      isValidNeuterKey(neuter) &&
      isPetCohabitationKey(cohabitation)
    ) {
      next.petsCount = rawCount;
      next.petsSpecies = species.join(",");
      next.petsVaccine = vaccine;
      next.petsNeuter = neuter;
      next.petsCohabitation = cohabitation;
      next.pets = formatPetsSummary({
        count: rawCount,
        species,
        vaccine: vaccine as PetVaccineKey,
        neuter: neuter as PetNeuterKey,
        cohabitation: cohabitation as PetCohabitationKey,
        ...(legacyNote ? { legacyNote } : {}),
      });
    } else {
      delete next.pets;
    }
    return next;
  }

  if (options?.preserveLegacyWhenNoCount && serverLegacyPets?.trim()) {
    next.pets = serverLegacyPets.trim();
  } else {
    delete next.pets;
  }
  return next;
}

export const draftSchema = z
  .object(
    Object.fromEntries(
      applicationGroups
        .flatMap((g) => g.fields)
        .map((f) => [f.key, z.string().max(1500).optional()]),
    ),
  )
  .strict();
export function minimumPeople(a: Record<string, string | undefined>) {
  return 1 + Number(a.child === "1") + Number(a.elder === "1");
}
export const adoptionSchema = schema(
  applicationGroups,
  undefined,
  new Set(["pets"]),
)
  .superRefine((answers, ctx) => {
    if (Number(answers.people) < minimumPeople(answers))
      ctx.addIssue({
        code: "custom",
        path: ["people"],
        message: "Household too small",
      });
    for (const key of ["adult", "housing", "updates"]) {
      if (answers[key] !== "1")
        ctx.addIssue({
          code: "custom",
          path: [key],
          message: "Eligibility required",
        });
    }
    if (answers.signature !== answers.name)
      ctx.addIssue({
        code: "custom",
        path: ["signature"],
        message: "Signature mismatch",
      });

    // Required current-pets count (0-99) and conditional fields when > 0
    if (
      !answers.petsCount ||
      !/^(?:0|[1-9]\d?)$/.test(answers.petsCount)
    ) {
      ctx.addIssue({
        code: "custom",
        path: ["petsCount"],
        message: "Pet count (0-99) required",
      });
    } else if (Number(answers.petsCount) > 0) {
      const species = parsePetSpeciesInput(answers.petsSpecies);
      if (!species || species.length === 0) {
        ctx.addIssue({
          code: "custom",
          path: ["petsSpecies"],
          message: "Pet species required",
        });
      }
      if (!answers.petsVaccine || !isValidVaccineKey(answers.petsVaccine)) {
        ctx.addIssue({
          code: "custom",
          path: ["petsVaccine"],
          message: "Vaccination status required",
        });
      }
      if (!answers.petsNeuter || !isValidNeuterKey(answers.petsNeuter)) {
        ctx.addIssue({
          code: "custom",
          path: ["petsNeuter"],
          message: "Neutering status required",
        });
      }
      if (!isPetCohabitationKey(answers.petsCohabitation)) {
        ctx.addIssue({
          code: "custom",
          path: ["petsCohabitation"],
          message: "Cohabitation experience required",
        });
      }
    }
  })
  .transform((answers) => deriveApplicationPets(answers));
export const lifestyleSchema = schema(lifestyleGroups, requiredLifestyleKeys);
export function clean(input: Answers) {
  return Object.fromEntries(
    Object.entries(input).filter(
      ([key, v]) => key !== "abandoned" && key !== "past" && v !== "",
    ),
  );
}
