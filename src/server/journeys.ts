import type { Prisma } from "@prisma/client";
import { db } from "./db";
import { mail, notify } from "./adoption/mail";
import { carePlan, monthAnniversary, photoMonths } from "./journey-plan";

const day = 86_400_000;
const includeTasks = {
  tasks: { orderBy: [{ dueAt: "asc" }, { key: "asc" }] },
} satisfies Prisma.AdoptionJourneyInclude;

export async function startJourney(
  tx: Prisma.TransactionClient,
  applicationId: string,
  handoffAt: Date,
) {
  const application = await tx.adoptionApplication.findUniqueOrThrow({
    where: { id: applicationId },
    select: {
      pet: {
        select: {
          id: true,
          name: true,
          shelterId: true,
          species: true,
          ageMonths: true,
          neutered: true,
          vaccinated: true,
          microchipped: true,
        },
      },
    },
  });
  const { id: petId, name: petName, ...snapshot } = application.pet;
  const journey = await tx.adoptionJourney.upsert({
    where: { applicationId },
    update: {},
    create: { applicationId, petId, petName, handoffAt, ...snapshot },
    include: { tasks: { select: { key: true } } },
  });
  const existing = new Set(journey.tasks.map((t) => t.key));
  const plan = [
    ...carePlan(journey, journey.handoffAt),
    ...photoMonths.map((month) => ({
      key: `photo-${month}`,
      kind: "PHOTO",
      milestone: `month${month}`,
      dueAt: monthAnniversary(journey.handoffAt, month),
    })),
  ];
  const missing = plan
    .filter((t) => !existing.has(t.key))
    .map(({ key, kind, milestone, dueAt }) => ({
      journeyId: journey.id,
      key,
      kind,
      milestone,
      dueAt,
    }));
  if (missing.length) await tx.journeyTask.createMany({ data: missing });
}

export async function ensureOwnerJourney(
  applicationId: string,
  userId: string,
) {
  if (!applicationId || !userId) return null;
  const where = { applicationId, application: { userId } };
  const existing = await db.adoptionJourney.findFirst({
    where,
    include: includeTasks,
  });
  if (existing?.tasks.length) return existing;
  const handoff = await db.adoptionFollowup.findFirst({
    where: { ...where, sequence: 1 },
    select: { handoffAt: true },
  });
  if (!handoff) return null;
  return db.$transaction(async (tx) => {
    await startJourney(tx, applicationId, handoff.handoffAt);
    return tx.adoptionJourney.findFirst({ where, include: includeTasks });
  });
}

export async function setCareTask(
  userId: string,
  taskId: string,
  complete: boolean,
) {
  if (!userId || !taskId || typeof complete !== "boolean") return false;
  const where = {
    id: taskId,
    kind: "CARE",
    journey: { application: { userId } },
  };
  const result = await db.journeyTask.updateMany({
    where,
    data: { completedAt: complete ? new Date() : null },
  });
  return result.count === 1;
}

function sameTaipeiMonth(a: Date, b: Date) {
  const localMonth = (date: Date) =>
    new Date(+date + 8 * 3_600_000).toISOString().slice(0, 7);
  return localMonth(a) === localMonth(b);
}

export function photoPeriod(
  handoffAt: Date,
  now: Date,
  requested?: number | null,
) {
  if (now < handoffAt) return undefined;
  const eligible = photoMonths.filter((month) => {
    const due = monthAnniversary(handoffAt, month);
    return (
      sameTaipeiMonth(due, now) || (+now >= +due && +now < +due + 14 * day)
    );
  });
  if (requested != null)
    return eligible.includes(requested) ? requested : undefined;
  return (
    eligible.find((month) =>
      sameTaipeiMonth(monthAnniversary(handoffAt, month), now),
    ) ?? eligible.at(-1)
  );
}

export async function completePhotoTask(
  tx: Prisma.TransactionClient,
  applicationId: string,
  ownerId: string,
  month?: number | null,
  now = new Date(),
) {
  if (!ownerId) return false;
  const handoff = await tx.adoptionFollowup.findFirst({
    where: { applicationId, sequence: 1, application: { userId: ownerId } },
    select: { handoffAt: true },
  });
  if (!handoff) return false;
  const period = photoPeriod(handoff.handoffAt, now, month);
  if (period == null) return false;
  const where = {
    kind: "PHOTO",
    key: `photo-${period}`,
    journey: { applicationId, application: { userId: ownerId } },
  };
  let task = await tx.journeyTask.findFirst({ where });
  if (!task) {
    await startJourney(tx, applicationId, handoff.handoffAt);
    task = await tx.journeyTask.findFirst({ where });
  }
  if (!task) return false;
  if (!task.completedAt)
    await tx.journeyTask.updateMany({
      where: { id: task.id, ...where, completedAt: null },
      data: { completedAt: now },
    });
  return true;
}

export async function backfillJourneys() {
  for (;;) {
    const rows = await db.adoptionFollowup.findMany({
      where: {
        sequence: 1,
        application: {
          userId: { not: null },
          OR: [{ journey: null }, { journey: { tasks: { none: {} } } }],
        },
      },
      select: { applicationId: true, handoffAt: true },
      take: 50,
    });
    if (!rows.length) return;
    for (const row of rows)
      await db.$transaction((tx) =>
        startJourney(tx, row.applicationId, row.handoffAt),
      );
  }
}

export async function runPhotoReminders(now = new Date()) {
  await backfillJourneys();
  // Expire the invitation after two weeks so older missed periods never create a burst.
  const due: Prisma.JourneyTaskWhereInput = {
    kind: "PHOTO",
    completedAt: null,
    dueAt: { lte: now, gt: new Date(+now - 14 * day) },
    reminderCount: { lt: 2 },
    OR: [
      { lastRemindedAt: null },
      { lastRemindedAt: { lte: new Date(+now - 7 * day) } },
    ],
    journey: { application: { userId: { not: null } } },
  };
  let total = 0;
  for (;;) {
    const rows = await db.journeyTask.findMany({
      where: due,
      select: { id: true },
      take: 100,
    });
    if (!rows.length) return total;
    for (const { id } of rows) {
      const notice = await db.$transaction(async (tx) => {
        const changed = await tx.journeyTask.updateMany({
          where: { id, ...due },
          data: { reminderCount: { increment: 1 }, lastRemindedAt: now },
        });
        if (!changed.count) return null;
        const task = await tx.journeyTask.findUniqueOrThrow({
          where: { id },
          include: {
            journey: { include: { application: { select: { userId: true } } } },
          },
        });
        const { petId, petName, application } = task.journey;
        const month = task.key.substring("photo-".length);
        return notify(
          tx,
          application.userId!,
          `${petName} 的生活相簿 / A moment at home`,
          `第 ${month} 個月了！有空時，歡迎分享 ${petName} 的一張生活照。 Share a photo for month ${month} whenever you like. /me/adopted/${petId}/photos?month=${month}`,
        );
      });
      if (notice) {
        total++;
        await Promise.allSettled([mail.deliver(notice.id)]);
      }
    }
  }
}

export async function runCareReminders(now = new Date()) {
  const due: Prisma.JourneyTaskWhereInput = {
    kind: "CARE",
    completedAt: null,
    reminderCount: 0,
    dueAt: { gt: new Date(+now - day), lte: new Date(+now + day) },
    journey: { application: { userId: { not: null } } },
  };
  let total = 0;
  for (;;) {
    const groups = await db.journeyTask.findMany({
      where: due,
      select: { journeyId: true, milestone: true },
      distinct: ["journeyId", "milestone"],
      take: 64,
    });
    if (!groups.length) return total;
    for (const group of groups) {
      const notice = await db.$transaction(async (tx) => {
        const claimed = await tx.journeyTask.updateMany({
          where: { ...due, ...group },
          data: { reminderCount: 1, lastRemindedAt: now },
        });
        if (!claimed.count) return null;
        const journey = await tx.adoptionJourney.findUniqueOrThrow({
          where: { id: group.journeyId },
          include: { application: { select: { userId: true } } },
        });
        const stage = carePlan(journey, journey.handoffAt).find(
          (t) => t.milestone === group.milestone,
        )?.label;
        return notify(
          tx,
          journey.application.userId!,
          `${journey.petName} 的照護提醒 / Care reminder`,
          `${stage?.[0] ?? ""}的待辦已備好，歡迎到領養旅程查看。 ${stage?.[1] ?? ""} checklist: /me/adopted/${journey.petId}`,
        );
      });
      if (notice) {
        total++;
        await Promise.allSettled([mail.deliver(notice.id)]);
      }
    }
  }
}

export async function runJourneyReminders(now = new Date()) {
  // Photo reminders also materialize tasks for earlier handoffs.
  const photos = await runPhotoReminders(now);
  const care = await runCareReminders(now);
  return photos + care;
}
