import type { Prisma } from "@prisma/client";
import { z } from "zod";
import { db } from "./db";
import { open, seal } from "./adoption/private-data";
import { mail, notify } from "./adoption/mail";

const day = 86_400_000;
const input = z.object({
  wellbeing: z.enum(["SETTLING_IN", "DOING_WELL", "NEEDS_SUPPORT"]),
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
  return tx.adoptionFollowup.upsert({
    where: { applicationId_sequence: { applicationId, sequence: 1 } },
    update: {},
    create: {
      applicationId,
      openApplicationId: applicationId,
      sequence: 1,
      handoffAt,
      dueAt: atDay(handoffAt, 7),
    },
  });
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
        ? { pet: { shelterId: user.shelterId! } }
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
    note: r.noteEncrypted ? open<string>(r.noteEncrypted) : null,
  }));
}

// Notification is persisted in the business transaction. Email delivery is best effort.
async function deliver(ids: string[]) {
  await Promise.allSettled(ids.map((id) => mail.deliver(id)));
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
        application: { select: { pet: { select: { shelterId: true } } } },
      },
    });
    if (!row) return { result: denied, ids: [] };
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
        openApplicationId: null,
        wellbeing: payload.data.wellbeing,
        noteEncrypted: payload.data.note ? seal(payload.data.note) : null,
      },
    });
    if (!changed.count)
      return { result: { ok: false, reason: "submitted" } as const, ids: [] };
    const applicationId = row.applicationId;
    const dueAt =
      row.sequence === 1
        ? atDay(row.handoffAt, 30)
        : atDay(new Date(Math.max(row.dueAt.getTime(), now.getTime())), 90);
    await tx.adoptionFollowup.create({
      data: {
        applicationId,
        openApplicationId: applicationId,
        sequence: row.sequence + 1,
        handoffAt: row.handoffAt,
        dueAt,
      },
    });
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
        shelterId: row.application.pet.shelterId,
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
      where: { id, application: { pet: { shelterId } } },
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
        application: { pet: { shelterId } },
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

export async function runFollowupReminders(now = new Date()): Promise<number> {
  let total = 0,
    lastId: string | undefined;
  const due = {
    dueAt: { lte: now },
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
      const notice = await db.$transaction(async (tx) => {
        const claimed = await tx.adoptionFollowup.updateMany({
          where: { id, ...due },
          data: { remindedAt: now },
        });
        if (!claimed.count) return null;
        const row = await tx.adoptionFollowup.findUniqueOrThrow({
          where: { id },
          select: { application: { select: { userId: true } } },
        });
        return notify(
          tx,
          row.application.userId!,
          "毛孩近況回報提醒 / Adoption check-in",
          "本次回報已到期，請至 /me/followups 分享近況。 Your scheduled adoption check-in is ready.",
        );
      });
      if (notice) {
        total++;
        await deliver([notice.id]);
      }
    }
    lastId = candidates[candidates.length - 1].id;
    if (candidates.length < 100) break;
  }
  return total;
}
