import { randomUUID } from "node:crypto";
import { z } from "zod";
import {
  MAX_HANDOFF_MESSAGES,
  canConfirmHandoffTime,
  emptyHandoffPlan,
  handoffLocationSchema,
  handoffMessageSchema,
  handoffRevisionSchema,
  parseHandoffPlan,
  taipeiLocalToUtcIso,
  type HandoffPlan,
  type HandoffRole,
} from "@/lib/handoff";
import { db } from "./db";
import { open, seal } from "./adoption/private-data";
import { mail, notify } from "./adoption/mail";
import { startFollowups } from "./followups";

export type HandoffActor = {
  id: string;
  role: string;
  shelterId?: string | null;
};

export type HandoffFailure =
  | "unauthorized"
  | "invalid"
  | "unavailable"
  | "stale"
  | "no_schedule"
  | "too_early"
  | "already_confirmed";

export type HandoffResult =
  | {
      ok: true;
      revision: number;
      completed?: boolean;
      petId?: string;
    }
  | { ok: false; reason: HandoffFailure };

const validId = z.string().min(1).max(160);
const HANDOFF_CONFLICT = "HANDOFF_CONFLICT";

export function readHandoffPlan(encrypted: string | null | undefined): HandoffPlan {
  if (!encrypted) return emptyHandoffPlan();
  try {
    return parseHandoffPlan(open<unknown>(encrypted));
  } catch {
    return emptyHandoffPlan();
  }
}

function resolveParticipant(
  actor: HandoffActor,
  app: {
    status: string;
    userId: string | null;
    pet: {
      status: string;
      listing: { ownerId: string; status: string } | null;
    };
  },
): { role: HandoffRole; recipientId: string } | null {
  if (!actor.id || actor.role !== "ADOPTER") return null;
  const listing = app.pet.listing;
  if (!listing || listing.status !== "PUBLISHED") return null;
  if (app.status !== "APPROVED" || app.pet.status !== "PENDING") return null;
  if (!app.userId || app.userId === listing.ownerId) return null;
  if (listing.ownerId === actor.id) {
    return { role: "rehomer", recipientId: app.userId };
  }
  if (app.userId === actor.id) {
    return { role: "adopter", recipientId: listing.ownerId };
  }
  return null;
}

function casePath(recipientRole: HandoffRole, applicationId: string): string {
  return recipientRole === "rehomer"
    ? `/rehome/applications/${encodeURIComponent(applicationId)}#handoff-${encodeURIComponent(applicationId)}`
    : `/me/applications#handoff-${encodeURIComponent(applicationId)}`;
}

async function deliverAll(ids: string[]) {
  if (!ids.length) return;
  await Promise.allSettled(ids.map((id) => mail.deliver(id)));
}

export async function sendHandoffMessage(
  actor: HandoffActor,
  applicationId: string,
  rawMessage: unknown,
  expectedRevision: unknown,
  now = new Date(),
): Promise<HandoffResult> {
  if (!actor?.id || actor.role !== "ADOPTER") {
    return { ok: false, reason: "unauthorized" };
  }
  const idParsed = validId.safeParse(applicationId);
  const msgParsed = handoffMessageSchema.safeParse(rawMessage);
  const revParsed = handoffRevisionSchema.safeParse(expectedRevision);
  if (!idParsed.success || !msgParsed.success || !revParsed.success) {
    return { ok: false, reason: "invalid" };
  }

  const outcome = await db.$transaction(async (tx) => {
    const app = await tx.adoptionApplication.findUnique({
      where: { id: idParsed.data },
      select: {
        id: true,
        petId: true,
        userId: true,
        status: true,
        handoffPlan: true,
        handoffRevision: true,
        pet: {
          select: {
            name: true,
            status: true,
            listing: { select: { ownerId: true, status: true } },
          },
        },
      },
    });
    if (!app) {
      return {
        result: { ok: false, reason: "unauthorized" } as const,
        noticeIds: [] as string[],
      };
    }
    const participant = resolveParticipant(actor, app);
    if (!participant) {
      return {
        result: { ok: false, reason: "unavailable" } as const,
        noticeIds: [] as string[],
      };
    }
    if (app.handoffRevision !== revParsed.data) {
      return {
        result: { ok: false, reason: "stale" } as const,
        noticeIds: [] as string[],
      };
    }

    const current = readHandoffPlan(app.handoffPlan);
    const nextPlan: HandoffPlan = {
      ...current,
      messages: [
        ...current.messages,
        {
          id: randomUUID(),
          role: participant.role,
          body: msgParsed.data,
          sentAt: now.toISOString(),
        },
      ].slice(-MAX_HANDOFF_MESSAGES),
    };

    const updated = await tx.adoptionApplication.updateMany({
      where: {
        id: app.id,
        status: "APPROVED",
        handoffRevision: revParsed.data,
        pet: { status: "PENDING" },
      },
      data: {
        handoffPlan: seal(nextPlan),
        handoffRevision: { increment: 1 },
      },
    });
    if (!updated.count) {
      return {
        result: { ok: false, reason: "stale" } as const,
        noticeIds: [] as string[],
      };
    }

    const recipientRole: HandoffRole =
      participant.role === "rehomer" ? "adopter" : "rehomer";
    const notice = await notify(
      tx,
      participant.recipientId,
      "交接訊息 · Handoff message",
      `${app.pet.name} · 對方留下了交接訊息，請開啟案件查看。 New handoff message. ${casePath(recipientRole, app.id)}`,
    );

    return {
      result: {
        ok: true,
        revision: revParsed.data + 1,
        petId: app.petId,
      } as const,
      noticeIds: [notice.id],
    };
  });

  await deliverAll(outcome.noticeIds);
  return outcome.result;
}

export async function scheduleHandoff(
  actor: HandoffActor,
  applicationId: string,
  rawTaipeiDateTime: unknown,
  rawLocation: unknown,
  expectedRevision: unknown,
  now = new Date(),
): Promise<HandoffResult> {
  if (!actor?.id || actor.role !== "ADOPTER") {
    return { ok: false, reason: "unauthorized" };
  }
  const idParsed = validId.safeParse(applicationId);
  const locParsed = handoffLocationSchema.safeParse(rawLocation);
  const revParsed = handoffRevisionSchema.safeParse(expectedRevision);
  const scheduledAtIso =
    typeof rawTaipeiDateTime === "string"
      ? taipeiLocalToUtcIso(rawTaipeiDateTime)
      : null;

  if (
    !idParsed.success ||
    !locParsed.success ||
    !revParsed.success ||
    !scheduledAtIso
  ) {
    return { ok: false, reason: "invalid" };
  }

  const outcome = await db.$transaction(async (tx) => {
    const app = await tx.adoptionApplication.findUnique({
      where: { id: idParsed.data },
      select: {
        id: true,
        petId: true,
        userId: true,
        status: true,
        handoffPlan: true,
        handoffRevision: true,
        pet: {
          select: {
            name: true,
            status: true,
            listing: { select: { ownerId: true, status: true } },
          },
        },
      },
    });
    if (!app) {
      return {
        result: { ok: false, reason: "unauthorized" } as const,
        noticeIds: [] as string[],
      };
    }
    const participant = resolveParticipant(actor, app);
    if (!participant || participant.role !== "rehomer") {
      return {
        result: {
          ok: false,
          reason: participant ? "unauthorized" : "unavailable",
        } as const,
        noticeIds: [] as string[],
      };
    }
    if (app.handoffRevision !== revParsed.data) {
      return {
        result: { ok: false, reason: "stale" } as const,
        noticeIds: [] as string[],
      };
    }

    const current = readHandoffPlan(app.handoffPlan);
    const nextPlan: HandoffPlan = {
      ...current,
      schedule: {
        scheduledAt: scheduledAtIso,
        location: locParsed.data,
        updatedAt: now.toISOString(),
        updatedBy: "rehomer",
      },
      confirmations: {
        rehomerConfirmedAt: null,
        adopterConfirmedAt: null,
      },
    };

    const updated = await tx.adoptionApplication.updateMany({
      where: {
        id: app.id,
        status: "APPROVED",
        handoffRevision: revParsed.data,
        pet: { status: "PENDING" },
      },
      data: {
        handoffPlan: seal(nextPlan),
        handoffRevision: { increment: 1 },
      },
    });
    if (!updated.count) {
      return {
        result: { ok: false, reason: "stale" } as const,
        noticeIds: [] as string[],
      };
    }

    await tx.auditLog.create({
      data: {
        actorId: actor.id,
        action: "HANDOFF_SCHEDULED",
        entity: "application",
        entityId: app.id,
        createdAt: now,
        meta: JSON.stringify({ scheduledAt: scheduledAtIso }),
      },
    });

    const notice = await notify(
      tx,
      participant.recipientId,
      "交接時間地點更新 · Handoff scheduled",
      `${app.pet.name} · 送養人已更新交接預約，請查看並重新確認。 Handoff schedule updated. ${casePath("adopter", app.id)}`,
    );

    return {
      result: {
        ok: true,
        revision: revParsed.data + 1,
        petId: app.petId,
      } as const,
      noticeIds: [notice.id],
    };
  });

  await deliverAll(outcome.noticeIds);
  return outcome.result;
}

export async function confirmMemberHandoff(
  actor: HandoffActor,
  applicationId: string,
  expectedRevision: unknown,
  now = new Date(),
): Promise<HandoffResult> {
  if (!actor?.id || actor.role !== "ADOPTER") {
    return { ok: false, reason: "unauthorized" };
  }
  const idParsed = validId.safeParse(applicationId);
  const revParsed = handoffRevisionSchema.safeParse(expectedRevision);
  if (!idParsed.success || !revParsed.success) {
    return { ok: false, reason: "invalid" };
  }

  let outcome: { result: HandoffResult; noticeIds: string[] };
  try {
    outcome = await db.$transaction(async (tx) => {
      const app = await tx.adoptionApplication.findUnique({
        where: { id: idParsed.data },
        select: {
          id: true,
          petId: true,
          userId: true,
          status: true,
          handoffPlan: true,
          handoffRevision: true,
          pet: {
            select: {
              name: true,
              status: true,
              listing: { select: { ownerId: true, status: true } },
            },
          },
        },
      });
      if (!app) {
        return {
          result: { ok: false, reason: "unauthorized" } as const,
          noticeIds: [] as string[],
        };
      }
      const participant = resolveParticipant(actor, app);
      if (!participant) {
        return {
          result: { ok: false, reason: "unavailable" } as const,
          noticeIds: [] as string[],
        };
      }
      if (app.handoffRevision !== revParsed.data) {
        return {
          result: { ok: false, reason: "stale" } as const,
          noticeIds: [] as string[],
        };
      }

      const current = readHandoffPlan(app.handoffPlan);
      if (!current.schedule) {
        return {
          result: { ok: false, reason: "no_schedule" } as const,
          noticeIds: [] as string[],
        };
      }
      if (!canConfirmHandoffTime(current.schedule, now)) {
        return {
          result: { ok: false, reason: "too_early" } as const,
          noticeIds: [] as string[],
        };
      }

      const alreadyConfirmed =
        participant.role === "rehomer"
          ? Boolean(current.confirmations.rehomerConfirmedAt)
          : Boolean(current.confirmations.adopterConfirmedAt);
      if (alreadyConfirmed) {
        return {
          result: { ok: false, reason: "already_confirmed" } as const,
          noticeIds: [] as string[],
        };
      }

      const nowIso = now.toISOString();
      const confirmations = {
        rehomerConfirmedAt:
          participant.role === "rehomer"
            ? nowIso
            : current.confirmations.rehomerConfirmedAt,
        adopterConfirmedAt:
          participant.role === "adopter"
            ? nowIso
            : current.confirmations.adopterConfirmedAt,
      };
      const bothConfirmed = Boolean(
        confirmations.rehomerConfirmedAt && confirmations.adopterConfirmedAt,
      );

      const nextPlan: HandoffPlan = {
        ...current,
        confirmations,
      };

      const updated = await tx.adoptionApplication.updateMany({
        where: {
          id: app.id,
          status: "APPROVED",
          handoffRevision: revParsed.data,
          pet: { status: "PENDING" },
        },
        data: {
          handoffPlan: seal(nextPlan),
          handoffRevision: { increment: 1 },
        },
      });
      if (!updated.count) {
        return {
          result: { ok: false, reason: "stale" } as const,
          noticeIds: [] as string[],
        };
      }

      if (!bothConfirmed) {
        const recipientRole: HandoffRole =
          participant.role === "rehomer" ? "adopter" : "rehomer";
        const notice = await notify(
          tx,
          participant.recipientId,
          "對方已確認交接 · Handoff confirmation",
          `${app.pet.name} · 對方已確認完成交接，請你也按下確認。 Please confirm handoff. ${casePath(recipientRole, app.id)}`,
        );
        return {
          result: {
            ok: true,
            completed: false,
            revision: revParsed.data + 1,
            petId: app.petId,
          } as const,
          noticeIds: [notice.id],
        };
      }

      const petChanged = await tx.pet.updateMany({
        where: { id: app.petId, status: "PENDING" },
        data: { status: "ADOPTED" },
      });
      if (!petChanged.count) {
        throw new Error(HANDOFF_CONFLICT);
      }

      const handoffLog = await tx.auditLog.create({
        data: {
          actorId: actor.id,
          action: "HANDOFF",
          entity: "application",
          entityId: app.id,
          createdAt: now,
          meta: JSON.stringify({ memberHandoff: true }),
        },
      });

      if (app.userId) {
        await startFollowups(tx, app.id, handoffLog.createdAt);
      }

      const [rehomerNotice, adopterNotice] = await Promise.all([
        notify(
          tx,
          app.pet.listing!.ownerId,
          "已完成交接 · Handoff completed",
          `${app.pet.name} · 雙方已完成交接，可追蹤回報狀態與已分享相片。 Both sides confirmed handoff. ${casePath("rehomer", app.id)}`,
        ),
        notify(
          tx,
          app.userId!,
          "已完成交接 · Handoff completed",
          `${app.pet.name} · 雙方已完成交接，領養旅程與近況追蹤已啟動。 Adoption journey started. /me/adopted/${encodeURIComponent(app.petId)}`,
        ),
      ]);

      return {
        result: {
          ok: true,
          completed: true,
          revision: revParsed.data + 1,
          petId: app.petId,
        } as const,
        noticeIds: [rehomerNotice.id, adopterNotice.id],
      };
    });
  } catch (error) {
    if (error instanceof Error && error.message === HANDOFF_CONFLICT) {
      return { ok: false, reason: "unavailable" };
    }
    throw error;
  }

  await deliverAll(outcome.noticeIds);
  return outcome.result;
}
