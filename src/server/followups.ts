import type { Prisma } from "@prisma/client";
import { z } from "zod";
import { db } from "./db";
import { open, seal } from "./adoption/private-data";
import {
  mail,
  notify,
  type FollowupReminderEmailContext,
} from "./adoption/mail";
import { startJourney } from "./journeys";
import { monthAnniversary } from "./journey-plan";

const day = 86_400_000;
const input = z.object({
  wellbeing: z.enum(["SETTLING_IN", "DOING_WELL", "NEEDS_SUPPORT"]),
  needsHelp: z.boolean().default(false),
  diet: z.string().trim().max(500).default(""),
  health: z.string().trim().max(500).default(""),
  note: z.string().trim().max(2000).optional().default(""),
});
type User = { id: string; role: string; shelterId: string | null };
type Wellbeing = z.infer<typeof input>["wellbeing"];
type Failure = "unauthorized" | "invalid" | "early" | "submitted" | "pending";
type Result = { ok: true } | { ok: false; reason: Failure };
const success = { ok: true } as const;
const denied = { ok: false, reason: "unauthorized" } as const;
const validId = z.string().min(1).max(200);
const atDay = (from: Date, days: number) =>
  new Date(from.getTime() + days * day);

export async function startFollowups(
  tx: Prisma.TransactionClient,
  applicationId: string,
  handoffAt: Date,
) {
  const first = await tx.adoptionFollowup.upsert({
    where: { applicationId_sequence: { applicationId, sequence: 1 } },
    update: {},
    create: {
      applicationId,
      sequence: 1,
      handoffAt,
      dueAt: atDay(handoffAt, 7),
    },
  });
  for (const [sequence, months] of [
    [2, 1],
    [3, 3],
  ]) {
    await tx.adoptionFollowup.upsert({
      where: { applicationId_sequence: { applicationId, sequence } },
      update: {},
      create: {
        applicationId,
        sequence,
        handoffAt: first.handoffAt,
        dueAt: monthAnniversary(first.handoffAt, months),
      },
    });
  }
  await startJourney(tx, applicationId, first.handoffAt);
  return first;
}

export async function listFollowups(
  user: User,
  options: { scope: "owner" | "shelter"; applicationId?: string },
) {
  const shelter = options.scope === "shelter";
  if (
    !user?.id ||
    (options.scope !== "owner" && !shelter) ||
    (shelter && (user.role !== "SHELTER_STAFF" || !user.shelterId))
  )
    return [];
  const rows = await db.adoptionFollowup.findMany({
    where: {
      applicationId: options.applicationId,
      application: shelter
        ? { journey: { shelterId: user.shelterId! } }
        : { userId: user.id },
    },
    include: {
      application: {
        select: {
          pet: {
            select: {
              id: true,
              name: true,
              shelter: { select: { name: true } },
            },
          },
        },
      },
    },
    orderBy: [{ dueAt: "asc" }, { id: "asc" }],
  });
  return rows.map((r) => ({
    id: r.id,
    applicationId: r.applicationId,
    petId: r.application.pet.id,
    petName: r.application.pet.name,
    shelterName: r.application.pet.shelter.name,
    sequence: r.sequence,
    dueAt: r.dueAt,
    handoffAt: r.handoffAt,
    submittedAt: r.submittedAt,
    remindedAt: r.remindedAt,
    acknowledgedAt: r.acknowledgedAt,
    wellbeing: r.wellbeing as Wellbeing | null,
    diet: r.dietEncrypted ? open<string>(r.dietEncrypted) : null,
    health: r.healthEncrypted ? open<string>(r.healthEncrypted) : null,
    note: r.noteEncrypted ? open<string>(r.noteEncrypted) : null,
  }));
}

// Notification is persisted in the business transaction. Email delivery is best effort.
async function deliver(ids: string[], context?: FollowupReminderEmailContext) {
  await Promise.allSettled(
    ids.map((id) => (context ? mail.deliver(id, context) : mail.deliver(id))),
  );
}

export async function submitFollowup(
  user: User,
  id: string,
  raw: unknown,
  now = new Date(),
): Promise<Result> {
  const payload = input.safeParse(raw);
  if (!user?.id) return denied;
  if (!validId.safeParse(id).success || !payload.success)
    return { ok: false, reason: "invalid" };
  const outcome = await db.$transaction(async (tx) => {
    const row = await tx.adoptionFollowup.findFirst({
      where: { id, application: { userId: user.id } },
      include: {
        application: { select: { journey: { select: { shelterId: true } } } },
      },
    });
    if (!row?.application.journey) return { result: denied, ids: [] };
    if (row.submittedAt)
      return { result: { ok: false, reason: "submitted" } as const, ids: [] };
    if (now < row.dueAt)
      return { result: { ok: false, reason: "early" } as const, ids: [] };
    const changed = await tx.adoptionFollowup.updateMany({
      where: {
        id,
        submittedAt: null,
        dueAt: { lte: now },
        application: { userId: user.id },
      },
      data: {
        submittedAt: now,
        dietEncrypted: payload.data.diet ? seal(payload.data.diet) : null,
        healthEncrypted: payload.data.health ? seal(payload.data.health) : null,
        wellbeing: payload.data.wellbeing,
        noteEncrypted: payload.data.note ? seal(payload.data.note) : null,
      },
    });
    if (!changed.count)
      return { result: { ok: false, reason: "submitted" } as const, ids: [] };
    const applicationId = row.applicationId;
    if (payload.data.needsHelp || payload.data.wellbeing === "NEEDS_SUPPORT") {
      await tx.helpRequest.create({
        data: {
          applicationId,
          followupId: id,
          bodyEncrypted: seal(
            payload.data.note ||
              "領養人希望收容所就這次近況回報聯繫。 / Please contact me about this check-in.",
          ),
        },
      });
    }
    await tx.auditLog.create({
      data: {
        actorId: user.id,
        entity: "AdoptionFollowup",
        entityId: id,
        action: "FOLLOWUP_SUBMITTED",
      },
    });
    const staff = await tx.user.findMany({
      where: {
        role: "SHELTER_STAFF",
        shelterId: row.application.journey.shelterId,
      },
      select: { id: true },
    });
    const ids: string[] = [];
    for (const member of staff) {
      const n = await notify(
        tx,
        member.id,
        "領養近況已送達 / Adoption update",
        "請至收容所的領養追蹤頁查看。 Review the new update at /shelter/followups.",
      );
      ids.push(n.id);
    }
    return { result: success, ids };
  });
  await deliver(outcome.ids);
  return outcome.result;
}

export async function acknowledgeFollowup(
  user: User,
  id: string,
  now = new Date(),
): Promise<Result> {
  if (!user?.id || user.role !== "SHELTER_STAFF" || !user.shelterId)
    return denied;
  if (!validId.safeParse(id).success) return { ok: false, reason: "invalid" };
  const shelterId = user.shelterId;
  return db.$transaction(async (tx) => {
    const row = await tx.adoptionFollowup.findFirst({
      where: { id, application: { journey: { shelterId } } },
      select: { submittedAt: true, acknowledgedAt: true },
    });
    if (!row) return denied;
    if (!row.submittedAt) return { ok: false, reason: "pending" };
    if (row.acknowledgedAt) return success;
    const changed = await tx.adoptionFollowup.updateMany({
      where: {
        id,
        acknowledgedAt: null,
        submittedAt: { not: null },
        application: { journey: { shelterId } },
      },
      data: { acknowledgedAt: now, acknowledgedById: user.id },
    });
    if (changed.count)
      await tx.auditLog.create({
        data: {
          actorId: user.id,
          entity: "AdoptionFollowup",
          entityId: id,
          action: "FOLLOWUP_ACKNOWLEDGED",
        },
      });
    return success;
  });
}

export async function runFollowupReminders(now?: Date): Promise<number> {
  let total = 0,
    lastId: string | undefined;
  const due = {
    sequence: { lte: 3 },
    dueAt: { lte: now ?? new Date() },
    remindedAt: null,
    submittedAt: null,
    application: { userId: { not: null } },
  };
  while (true) {
    const candidates = await db.adoptionFollowup.findMany({
      where: { ...due, ...(lastId ? { id: { gt: lastId } } : {}) },
      orderBy: { id: "asc" },
      take: 100,
      select: { id: true },
    });
    if (!candidates.length) break;
    for (const { id } of candidates) {
      if ((await sendReminder(null, id, now)).ok) total++;
    }
    lastId = candidates[candidates.length - 1].id;
    if (candidates.length < 100) break;
  }
  return total;
}

export async function remind(actor: User, id: string, now?: Date) {
  if (!actor?.id || actor.role !== "SHELTER_STAFF" || !actor.shelterId)
    return denied;
  if (!validId.safeParse(id).success)
    return { ok: false, reason: "invalid" } as const;
  return sendReminder(actor, id, now);
}

async function sendReminder(actor: User | null, id: string, fixedTime?: Date) {
  const outcome = await db.$transaction(async (tx) => {
    if (
      actor &&
      !(await tx.user.findFirst({
        where: {
          id: actor.id,
          role: "SHELTER_STAFF",
          shelterId: actor.shelterId,
        },
        select: { id: true },
      }))
    )
      return null;
    const now = fixedTime ?? new Date();
    const claimed = await tx.adoptionFollowup.updateMany({
      where: {
        id,
        sequence: { gte: 1, lte: 3 },
        dueAt: { lte: now },
        submittedAt: null,
        application: {
          userId: { not: null },
          ...(actor ? { journey: { shelterId: actor.shelterId! } } : {}),
        },
        ...(actor
          ? {
              OR: [
                { remindedAt: null },
                { remindedAt: { lte: atDay(now, -1) } },
              ],
            }
          : { remindedAt: null }),
      },
      data: { remindedAt: now },
    });
    if (!claimed.count) return null;
    const row = await tx.adoptionFollowup.findUniqueOrThrow({
      where: { id },
      select: {
        sequence: true,
        dueAt: true,
        application: {
          select: { userId: true, pet: { select: { name: true } } },
        },
      },
    });
    const source = actor ? "manual" : "scheduled",
      actorId = actor?.id ?? null;
    await tx.followupReminder.create({
      data: { followupId: id, actorId, source, sentAt: now },
    });
    await tx.auditLog.create({
      data: {
        actorId,
        action: "FOLLOWUP_REMINDER_SENT",
        entity: "AdoptionFollowup",
        entityId: id,
        createdAt: now,
        meta: JSON.stringify({ source }),
      },
    });
    const notice = await notify(
      tx,
      row.application.userId!,
      "毛孩近況回報提醒 / Adoption check-in",
      `第 ${row.sequence} 期回報已到期，請分享毛孩近況。 Check-in ${row.sequence} is due. Please share an update. /me/followups#report-${encodeURIComponent(id)}`,
    );
    const context: FollowupReminderEmailContext = {
      kind: "followup_reminder",
      followupId: id,
      petName: row.application.pet.name,
      sequence: row.sequence,
      dueAt: row.dueAt,
    };
    return { notice, context };
  });
  if (!outcome) return { ok: false, reason: "unavailable" } as const;
  await deliver([outcome.notice.id], outcome.context);
  return success;
}
