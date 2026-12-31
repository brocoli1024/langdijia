import { randomUUID } from "node:crypto";
import type { PrismaClient } from "@prisma/client";
import {
  APPLICATION_EMAIL_NORMAL_INTERVAL_MS,
  getApplicationEmailPriority,
  isApplicationEmailStatus,
  isUrgentApplicationEmailStatus,
  readApplicationEmailFormat,
  sendApplicationStatusEmail,
  type ApplicationEmailFormat,
  type ApplicationEmailStatus,
} from "./application-email";
import {
  emitGasEmailWarning,
  isEligibleFollowupRecipient,
  isValidGasNotificationId,
  readFollowupEmailConfig,
  type FollowupEmailConfigResult,
  type FollowupEmailLimiter,
  type GasEmailWarning,
} from "./followup-email";
import {
  computeEmailBindingHash,
  resolveApplicationEmailPreference,
} from "./email-preference";

export const EMAIL_CLAIM_ENTITY = "EmailDelivery";
export const APPLICATION_EMAIL_CLAIM_PREFIX = "email_claim:application_status:";

const QUEUE_BATCH_LIMIT = 20;

function isUniqueConstraintError(error: unknown): boolean {
  return (
    typeof error === "object" &&
    error !== null &&
    "code" in error &&
    (error as { code?: unknown }).code === "P2002"
  );
}

export interface EnqueueApplicationEmailInput {
  notificationId: string;
  applicationId: string;
  userId: string;
  status: ApplicationEmailStatus;
}

export interface ProcessQueueOptions {
  config?: FollowupEmailConfigResult;
  format?: ApplicationEmailFormat;
  now?: () => number;
  limit?: number;
  onlyJobId?: string;
  fetchImpl?: typeof fetch;
  timeoutMs?: number;
  sleep?: (ms: number) => Promise<void>;
  limiter?: FollowupEmailLimiter;
  onWarn?: (warning: GasEmailWarning) => void;
}

export interface ProcessQueueSummary {
  processed: number;
  sent: number;
  deferred: number;
  cancelled: number;
  unconfirmed: number;
  skipped: number;
}

class ClaimRollbackError extends Error {
  constructor(
    readonly outcome: "deferred" | "cancelled" | "skipped",
    readonly warningReason?: GasEmailWarning["reason"],
  ) {
    super(outcome);
  }
}

export async function enqueueApplicationEmailJob(
  db: PrismaClient,
  input: EnqueueApplicationEmailInput,
  nowMs = Date.now(),
): Promise<{
  queued: boolean;
  jobId?: string;
  priority: 0 | 1;
  reason?: GasEmailWarning["reason"];
}> {
  if (!isValidGasNotificationId(input.notificationId)) {
    return { queued: false, priority: 0, reason: "invalid_notification_id" };
  }
  if (!isApplicationEmailStatus(input.status)) {
    return { queued: false, priority: 0, reason: "invalid_context" };
  }

  const priority = getApplicationEmailPriority(input.status);
  const now = new Date(nowMs);

  const [user, pref] = await Promise.all([
    db.user.findUnique({
      where: { id: input.userId },
      select: { id: true, email: true },
    }),
    db.applicationEmailPreference.findUnique({
      where: { userId: input.userId },
      select: {
        enabled: true,
        verifiedAt: true,
        verifiedEmailHash: true,
        lastNormalEmailAt: true,
      },
    }),
  ]);
  if (
    pref &&
    (!pref.enabled ||
      (user &&
        !resolveApplicationEmailPreference(user.id, user.email, pref).enabled))
  ) {
    return { queued: false, priority, reason: "user_opted_out" };
  }

  const availableAt =
    priority === 0 &&
    pref?.lastNormalEmailAt &&
    pref.lastNormalEmailAt.getTime() + APPLICATION_EMAIL_NORMAL_INTERVAL_MS >
      nowMs
      ? new Date(
          pref.lastNormalEmailAt.getTime() +
            APPLICATION_EMAIL_NORMAL_INTERVAL_MS,
        )
      : now;

  try {
    const job = await db.applicationEmailJob.create({
      data: {
        notificationId: input.notificationId,
        applicationId: input.applicationId,
        userId: input.userId,
        status: input.status,
        priority,
        state: "QUEUED",
        availableAt,
      },
      select: { id: true },
    });
    return { queued: true, jobId: job.id, priority };
  } catch (error) {
    if (isUniqueConstraintError(error)) {
      return { queued: false, priority, reason: "already_claimed" };
    }
    throw error;
  }
}

interface ClaimedDeliveryPayload {
  jobId: string;
  claimToken: string;
  claimId: string;
  notificationId: string;
  status: ApplicationEmailStatus;
  petName: string;
  submittedAt: Date | null;
  user: {
    email: string;
    locale: string;
    name: string;
    nickname: string | null;
    isDemo: boolean;
    suspendedAt: Date | null;
  };
}

async function cancelJob(
  db: PrismaClient,
  jobId: string,
  reason: string,
): Promise<boolean> {
  const res = await db.applicationEmailJob.updateMany({
    where: { id: jobId, state: "QUEUED" },
    data: { state: "CANCELLED", lastError: reason, claimToken: null },
  });
  return res.count > 0;
}

async function claimSingleApplicationEmailJob(
  db: PrismaClient,
  jobId: string,
  nowMs: number,
  onWarn: (warning: GasEmailWarning) => void,
): Promise<
  | { status: "claimed"; payload: ClaimedDeliveryPayload }
  | { status: "deferred" | "cancelled" | "skipped" }
> {
  const now = new Date(nowMs);
  const cutoff = new Date(nowMs - APPLICATION_EMAIL_NORMAL_INTERVAL_MS);
  const claimToken = randomUUID();

  try {
    const payload = await db.$transaction(async (tx) => {
      const job = await tx.applicationEmailJob.findUnique({
        where: { id: jobId },
      });
      if (!job || job.state !== "QUEUED" || job.availableAt > now) {
        throw new ClaimRollbackError("skipped");
      }

      if (!isApplicationEmailStatus(job.status)) {
        await tx.applicationEmailJob.updateMany({
          where: { id: job.id, state: "QUEUED" },
          data: {
            state: "CANCELLED",
            lastError: "invalid_context",
            claimToken: null,
          },
        });
        return { kind: "cancelled" as const, reason: "invalid_context" as const };
      }

      const [notification, application, user, existingPref] = await Promise.all([
        tx.notification.findUnique({
          where: { id: job.notificationId },
          select: { id: true, userId: true },
        }),
        tx.adoptionApplication.findUnique({
          where: { id: job.applicationId },
          select: {
            id: true,
            userId: true,
            status: true,
            submittedAt: true,
            pet: { select: { name: true } },
          },
        }),
        tx.user.findUnique({
          where: { id: job.userId },
          select: {
            id: true,
            email: true,
            locale: true,
            name: true,
            nickname: true,
            isDemo: true,
            suspendedAt: true,
          },
        }),
        tx.applicationEmailPreference.findUnique({
          where: { userId: job.userId },
          select: {
            enabled: true,
            verifiedAt: true,
            verifiedEmailHash: true,
            lastNormalEmailAt: true,
          },
        }),
      ]);

      // Re-verify ownership, existence, status freshness, preference, and recipient eligibility.
      if (!notification || notification.userId !== job.userId) {
        await tx.applicationEmailJob.updateMany({
          where: { id: job.id, state: "QUEUED" },
          data: {
            state: "CANCELLED",
            lastError: "missing_application",
            claimToken: null,
          },
        });
        return {
          kind: "cancelled" as const,
          reason: "missing_application" as const,
        };
      }
      if (!application || application.userId !== job.userId) {
        await tx.applicationEmailJob.updateMany({
          where: { id: job.id, state: "QUEUED" },
          data: {
            state: "CANCELLED",
            lastError: "missing_application",
            claimToken: null,
          },
        });
        return {
          kind: "cancelled" as const,
          reason: "missing_application" as const,
        };
      }
      if (application.status !== job.status) {
        await tx.applicationEmailJob.updateMany({
          where: { id: job.id, state: "QUEUED" },
          data: {
            state: "CANCELLED",
            lastError: "stale_status",
            claimToken: null,
          },
        });
        return { kind: "cancelled" as const, reason: "stale_status" as const };
      }
      if (!user) {
        await tx.applicationEmailJob.updateMany({
          where: { id: job.id, state: "QUEUED" },
          data: {
            state: "CANCELLED",
            lastError: "invalid_recipient",
            claimToken: null,
          },
        });
        return {
          kind: "cancelled" as const,
          reason: "invalid_recipient" as const,
        };
      }
      const recipient = isEligibleFollowupRecipient(user);
      if (!recipient.ok) {
        await tx.applicationEmailJob.updateMany({
          where: { id: job.id, state: "QUEUED" },
          data: {
            state: "CANCELLED",
            lastError: recipient.reason,
            claimToken: null,
          },
        });
        return { kind: "cancelled" as const, reason: recipient.reason };
      }
      if (
        !resolveApplicationEmailPreference(user.id, user.email, existingPref)
          .enabled
      ) {
        await tx.applicationEmailJob.updateMany({
          where: { id: job.id, state: "QUEUED" },
          data: {
            state: "CANCELLED",
            lastError: "user_opted_out",
            claimToken: null,
          },
        });
        return { kind: "cancelled" as const, reason: "user_opted_out" as const };
      }

      // Enforce per-user 10-minute spacing atomically for non-urgent jobs.
      if (!isUrgentApplicationEmailStatus(job.status)) {
        const expectedEmailHash = computeEmailBindingHash(user.id, user.email);
        await tx.applicationEmailPreference.upsert({
          where: { userId: job.userId },
          create: {
            userId: job.userId,
            enabled: true,
            verifiedAt: null,
            verifiedEmailHash: null,
            lastNormalEmailAt: null,
          },
          update: {},
        });
        const slot = await tx.applicationEmailPreference.updateMany({
          where: {
            userId: job.userId,
            enabled: true,
            AND: [
              {
                OR: [
                  { verifiedAt: null, verifiedEmailHash: null },
                  {
                    verifiedAt: { not: null },
                    verifiedEmailHash: expectedEmailHash,
                  },
                ],
              },
              {
                OR: [
                  { lastNormalEmailAt: null },
                  { lastNormalEmailAt: { lte: cutoff } },
                ],
              },
            ],
          },
          data: { lastNormalEmailAt: now },
        });
        if (!slot.count) {
          const latestPref = await tx.applicationEmailPreference.findUnique({
            where: { userId: job.userId },
            select: {
              enabled: true,
              verifiedAt: true,
              verifiedEmailHash: true,
              lastNormalEmailAt: true,
            },
          });
          if (
            !resolveApplicationEmailPreference(user.id, user.email, latestPref)
              .enabled
          ) {
            await tx.applicationEmailJob.updateMany({
              where: { id: job.id, state: "QUEUED" },
              data: {
                state: "CANCELLED",
                lastError: "user_opted_out",
                claimToken: null,
              },
            });
            return {
              kind: "cancelled" as const,
              reason: "user_opted_out" as const,
            };
          }
          const nextAt = latestPref?.lastNormalEmailAt
            ? new Date(
                Math.max(
                  nowMs + 1_000,
                  latestPref.lastNormalEmailAt.getTime() +
                    APPLICATION_EMAIL_NORMAL_INTERVAL_MS,
                ),
              )
            : new Date(nowMs + APPLICATION_EMAIL_NORMAL_INTERVAL_MS);
          await tx.applicationEmailJob.updateMany({
            where: { id: job.id, state: "QUEUED" },
            data: { availableAt: nextAt, claimToken: null },
          });
          return { kind: "deferred" as const };
        }
      }

      const claimed = await tx.applicationEmailJob.updateMany({
        where: { id: job.id, state: "QUEUED", availableAt: { lte: now } },
        data: { state: "CLAIMED", claimedAt: now, claimToken },
      });
      if (!claimed.count) {
        throw new ClaimRollbackError("skipped");
      }

      const claimId = `${APPLICATION_EMAIL_CLAIM_PREFIX}${job.notificationId}`;
      try {
        await tx.auditLog.create({
          data: {
            id: claimId,
            actorId: null,
            entity: EMAIL_CLAIM_ENTITY,
            entityId: job.notificationId,
            action: "CLAIMED",
            meta: "{}",
          },
        });
      } catch (error) {
        if (isUniqueConstraintError(error)) {
          await tx.applicationEmailJob.updateMany({
            where: { id: job.id, claimToken },
            data: {
              state: "CANCELLED",
              lastError: "already_claimed",
              claimToken: null,
            },
          });
          return {
            kind: "cancelled" as const,
            reason: "already_claimed" as const,
          };
        }
        throw error;
      }

      return {
        kind: "claimed" as const,
        payload: {
          jobId: job.id,
          claimToken,
          claimId,
          notificationId: job.notificationId,
          status: job.status,
          petName: application.pet.name,
          submittedAt: application.submittedAt,
          user: {
            email: user.email,
            locale: user.locale,
            name: user.name,
            nickname: user.nickname,
            isDemo: user.isDemo,
            suspendedAt: user.suspendedAt,
          },
        },
      };
    });

    if (payload.kind === "cancelled") {
      onWarn({ event: "application_email_skipped", reason: payload.reason });
      return { status: "cancelled" };
    }
    if (payload.kind === "deferred") {
      return { status: "deferred" };
    }
    return { status: "claimed", payload: payload.payload };
  } catch (error) {
    if (error instanceof ClaimRollbackError) {
      if (error.warningReason) {
        onWarn({
          event: "application_email_skipped",
          reason: error.warningReason,
        });
      }
      return { status: error.outcome };
    }
    onWarn({
      event: "application_email_failed",
      reason: "claim_unavailable",
    });
    return { status: "skipped" };
  }
}

export async function processApplicationEmailQueue(
  db: PrismaClient,
  options?: ProcessQueueOptions,
): Promise<ProcessQueueSummary> {
  const summary: ProcessQueueSummary = {
    processed: 0,
    sent: 0,
    deferred: 0,
    cancelled: 0,
    unconfirmed: 0,
    skipped: 0,
  };

  const config = options?.config ?? readFollowupEmailConfig(process.env);
  const onWarn = options?.onWarn ?? emitGasEmailWarning;
  if (config.status !== "ready") {
    if (config.status !== "unconfigured") {
      onWarn({ event: "application_email_skipped", reason: config.status });
    }
    return summary;
  }

  const nowFn = options?.now ?? Date.now;
  const now = new Date(nowFn());
  const format = options?.format ?? readApplicationEmailFormat(process.env);
  const take = Math.max(1, Math.min(options?.limit ?? QUEUE_BATCH_LIMIT, 100));

  const candidates = await db.applicationEmailJob.findMany({
    where: {
      ...(options?.onlyJobId ? { id: options.onlyJobId } : {}),
      state: "QUEUED",
      availableAt: { lte: now },
    },
    orderBy: [{ priority: "desc" }, { availableAt: "asc" }, { createdAt: "asc" }],
    take,
    select: { id: true },
  });

  for (const candidate of candidates) {
    summary.processed += 1;
    const claimResult = await claimSingleApplicationEmailJob(
      db,
      candidate.id,
      nowFn(),
      onWarn,
    );
    if (claimResult.status !== "claimed") {
      if (claimResult.status === "deferred") summary.deferred += 1;
      else if (claimResult.status === "cancelled") summary.cancelled += 1;
      else summary.skipped += 1;
      continue;
    }

    const { payload } = claimResult;
    let outcomeState: "SENT" | "UNCONFIRMED" | "CANCELLED" = "UNCONFIRMED";
    let lastError: string | null = null;
    try {
      const sendResult = await sendApplicationStatusEmail({
        config,
        notificationId: payload.notificationId,
        user: payload.user,
        context: {
          kind: "application_status",
          status: payload.status,
          petName: payload.petName,
          submittedAt: payload.submittedAt,
        },
        format,
        fetchImpl: options?.fetchImpl,
        timeoutMs: options?.timeoutMs,
        now: nowFn,
        sleep: options?.sleep,
        limiter: options?.limiter,
        onWarn,
      });
      if (sendResult.ok) {
        outcomeState = "SENT";
      } else if (sendResult.skipped) {
        outcomeState = "CANCELLED";
        lastError = sendResult.reason;
      } else {
        outcomeState = "UNCONFIRMED";
        lastError = sendResult.reason;
      }
    } catch {
      outcomeState = "UNCONFIRMED";
      lastError = "delivery_error";
      onWarn({ event: "application_email_failed", reason: "delivery_error" });
    }

    const finishedAt = new Date(nowFn());
    await Promise.all([
      db.applicationEmailJob
        .updateMany({
          where: { id: payload.jobId, claimToken: payload.claimToken },
          data: {
            state: outcomeState,
            lastError,
            ...(outcomeState === "SENT" ? { sentAt: finishedAt } : {}),
            claimToken: null,
          },
        })
        .catch(() => {}),
      db.auditLog
        .updateMany({
          where: { id: payload.claimId, entity: EMAIL_CLAIM_ENTITY },
          data: {
            action: outcomeState === "SENT" ? "SENT" : "UNCONFIRMED",
          },
        })
        .catch(() => {}),
    ]);

    if (outcomeState === "SENT") summary.sent += 1;
    else if (outcomeState === "CANCELLED") summary.cancelled += 1;
    else summary.unconfirmed += 1;
  }

  return summary;
}

export async function cancelQueuedApplicationEmailsForUser(
  db: PrismaClient,
  userId: string,
): Promise<number> {
  const res = await db.applicationEmailJob.updateMany({
    where: { userId, state: "QUEUED" },
    data: { state: "CANCELLED", lastError: "user_opted_out", claimToken: null },
  });
  return res.count;
}

export { cancelJob as _cancelQueuedJobForTest };
