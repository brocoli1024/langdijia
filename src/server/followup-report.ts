import { db } from "./db";
import { category, monthRange, parseFilters } from "@/lib/followup-report";
export async function getReport(
  actor: { id: string; role: string; shelterId: string | null },
  input: unknown = {},
  now = new Date(),
) {
  if (!actor?.id || actor.role !== "SHELTER_STAFF" || !actor.shelterId)
    throw Error("Forbidden");
  const shelterId = actor.shelterId;
  const filters = parseFilters(input, now);
  const [shelter, records] = await Promise.all([
    db.shelter.findUniqueOrThrow({
      where: { id: shelterId },
      select: { name: true },
    }),
    db.adoptionFollowup.findMany({
      where: {
        application: { journey: { shelterId } },
        dueAt: filters.month === "all" ? undefined : monthRange(filters.month),
      },
      select: {
        id: true,
        applicationId: true,
        sequence: true,
        dueAt: true,
        submittedAt: true,
        acknowledgedAt: true,
        remindedAt: true,
        reminders: {
          select: {
            id: true,
            source: true,
            sentAt: true,
            actor: { select: { name: true } },
          },
          orderBy: { sentAt: "desc" },
        },
        wellbeing: true,
        application: {
          select: { userId: true, pet: { select: { name: true } } },
        },
      },
      orderBy: [{ dueAt: "asc" }, { id: "asc" }],
    }),
  ]);
  const rows = records
    .map(
      ({ application, ...r }) =>
        ({
          ...r,
          petName: application.pet.name,
          hasOwner: Boolean(application.userId),
          wellbeing: category(r.wellbeing),
          status: r.submittedAt
            ? r.submittedAt <= r.dueAt
              ? "onTime"
              : "late"
            : r.dueAt <= now
              ? "overdue"
              : "upcoming",
        }) as const,
    )
    .filter(
      (r) =>
        (filters.status === "all" ||
          filters.status === r.status ||
          (filters.status === "submitted" && r.submittedAt) ||
          (filters.status === "pendingReview" &&
            !r.acknowledgedAt &&
            (Boolean(r.submittedAt) || r.dueAt <= now))) &&
        (filters.wellbeing === "all" || filters.wellbeing === r.wellbeing),
    );
  const wellbeing = {
    missing: 0,
    NEEDS_SUPPORT: 0,
    DOING_WELL: 0,
    SETTLING_IN: 0,
  };
  let due = 0,
    received = 0,
    submitted = 0;
  for (const r of rows) {
    wellbeing[r.wellbeing]++;
    if (r.submittedAt) submitted++;
    if (r.dueAt <= now) {
      due++;
      if (r.submittedAt) received++;
    }
  }
  const overdue = due - received;
  return {
    rows,
    filters,
    shelter: shelter.name,
    asOf: now,
    wellbeing,
    totals: {
      total: rows.length,
      due,
      received,
      submitted,
      overdue,
      upcoming: rows.length - submitted - overdue,
      support: wellbeing.NEEDS_SUPPORT,
      rate: due ? received / due : null,
    },
  };
}
export type FollowupReport = Awaited<ReturnType<typeof getReport>>;
