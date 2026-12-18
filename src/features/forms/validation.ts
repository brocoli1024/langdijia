import { z } from "zod";
import { applicationGroups, type Answers, type Group } from "./fields";
import { lifestyleGroups, requiredLifestyleKeys } from "./lifestyle";
function schema(groups: Group[], requiredKeys?: ReadonlySet<string>) {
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
    const required = requiredKeys ? requiredKeys.has(f.key) : !f.optional;
    shape[f.key] = required
      ? s
      : f.values
        ? z.union([s, z.literal("")]).optional()
        : s.optional();
  }
  return z.object(shape).strict();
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
export const adoptionSchema = schema(applicationGroups).superRefine(
  (answers, ctx) => {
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
  },
);
export const lifestyleSchema = schema(lifestyleGroups, requiredLifestyleKeys);
export function clean(input: Answers) {
  return Object.fromEntries(
    Object.entries(input).filter(
      ([key, v]) => key !== "abandoned" && key !== "past" && v !== "",
    ),
  );
}
