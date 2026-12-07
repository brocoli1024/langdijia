import { minimumPeople } from "@/features/forms/validation";
import { z } from "zod";
import { applicationGroups } from "@/features/forms/fields";
export const basicFields = applicationGroups
  .flatMap((g) => g.fields)
  .filter((f) =>
    "age phone city district people child elder homeType years pets"
      .split(" ")
      .includes(f.key),
  );
export const basicSchema = z
  .object(
    Object.fromEntries(
      basicFields.map((f) => [
        f.key,
        f.values
          ? z.string().refine((v) => f.values!.some((_, i) => String(i) === v))
          : f.key === "phone"
            ? z
                .string()
                .regex(/^[+0-9() -]{6,24}$/)
                .refine((s) => s.replace(/\D/g, "").length >= 6)
            : f.input === "number"
              ? z
                  .string()
                  .regex(/^\d{1,3}$/)
                  .refine(
                    (v) => +v <= 100 && +v >= (f.key === "people" ? 1 : 0),
                  )
              : z.string().trim().min(1).max(120),
      ]),
    ),
  )
  .refine((a) => Number(a.people) >= minimumPeople(a), {
    path: ["people"],
    message: "household",
  });
