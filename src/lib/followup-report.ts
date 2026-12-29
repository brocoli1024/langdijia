import { z } from "zod";
export const taipeiDate = (date: Date) =>
  new Date(date.getTime() + 8 * 3600000);
export const currentMonth = (date: Date) =>
  taipeiDate(date).toISOString().slice(0, 7);
export function shiftMonth(month: string, delta: number) {
  const date = new Date(month + "-01T00:00:00Z");
  date.setUTCMonth(date.getUTCMonth() + delta);
  return date.toISOString().split("-01T")[0];
}
export function monthRange(month: string) {
  const start = (m: string) => new Date(m + "-01T00:00:00+08:00");
  return { gte: start(month), lt: start(shiftMonth(month, 1)) };
}
const wellbeing = z.enum([
  "SETTLING_IN",
  "DOING_WELL",
  "NEEDS_SUPPORT",
  "missing",
]);
export function category(value: unknown) {
  return wellbeing.safeParse(value).data ?? "missing";
}
export function parseFilters(input: unknown, now = new Date()) {
  return z
    .object({
      month: z
        .string()
        .regex(/^(all|[1-9]\d{3}-(0[1-9]|1[0-2]))$/)
        .default(currentMonth(now)),
      status: z
        .enum([
          "all",
          "pendingReview",
          "submitted",
          "onTime",
          "late",
          "upcoming",
          "overdue",
        ])
        .default("all"),
      wellbeing: wellbeing.or(z.literal("all")).default("all"),
    })
    .parse(input);
}
export type ReportFilters = ReturnType<typeof parseFilters>;
