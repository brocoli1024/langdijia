import { mkdir, writeFile, unlink } from "node:fs/promises";
import path from "node:path";
import type { Prisma } from "@prisma/client";
import {
  emitFollowupEmailWarning,
  emitGasEmailWarning,
  isEligibleFollowupRecipient,
  isValidGasNotificationId,
  readFollowupEmailConfig,
  sendFollowupReminderEmail,
  type FollowupReminderEmailContext,
} from "./followup-email";
import {
  APPLICATION_EMAIL_NORMAL_INTERVAL_MS,
  isUrgentApplicationEmailStatus,
  isValidApplicationStatusContext,
  readApplicationEmailFormat,
  sendApplicationStatusEmail,
  type ApplicationStatusEmailContext,
} from "./application-email";
import {
  APPLICATION_EMAIL_CLAIM_PREFIX,
  EMAIL_CLAIM_ENTITY,
  enqueueApplicationEmailJob,
  processApplicationEmailQueue,
} from "./application-email-queue";
import {
  computeEmailBindingHash,
  resolveApplicationEmailPreference,
} from "./email-preference";

export type { FollowupReminderEmailContext, ApplicationStatusEmailContext };
export type NotificationEmailContext =
  | FollowupReminderEmailContext
  | ApplicationStatusEmailContext;

function isUniqueConstraintError(error: unknown): boolean {
  return (
    typeof error === "object" &&
    error !== null &&
    "code" in error &&
    (error as { code?: unknown }).code === "P2002"
  );
}

export async function notify(
  tx: Prisma.TransactionClient,
  userId: string,
  title: string,
  message: string,
) {
  return tx.notification.create({ data: { userId, title, message } });
}

export interface MailProvider {
  deliver(id: string, context?: NotificationEmailContext): Promise<void>;
}

async function writeOutboxCopy(notification: {
  id: string;
  title: string;
  message: string;
  user: { email: string };
}) {
  const directory = path.resolve(
    process.env.PAW_DATA_DIR || ".data",
    "outbox",
  );
  await mkdir(directory, { recursive: true });
  await writeFile(
    path.join(directory, notification.id + ".json"),
    JSON.stringify({
      to: notification.user.email,
      subject: notification.title,
      message: notification.message,
    }),
    { mode: 0o600 },
  );
}

export const mail: MailProvider = {
  async deliver(id, context) {
    const { db } = await import("../db");
    const n = await db.notification.findUnique({
      where: { id },
      include: {
        user: {
          select: {
            id: true,
            email: true,
            locale: true,
            name: true,
            nickname: true,
            isDemo: true,
            suspendedAt: true,
          },
        },
      },
    });
    if (!n) return;
    if (context?.kind === "followup_reminder") {
      const config = readFollowupEmailConfig(process.env);
      if (config.status === "ready") {
        await sendFollowupReminderEmail({
          config,
          notificationId: n.id,
          user: n.user,
          context,
        });
        return;
      }
      if (config.status !== "unconfigured") {
        emitFollowupEmailWarning({
          event: "followup_email_skipped",
          reason: config.status,
        });
        return;
      }
    } else if (context?.kind === "application_status") {
      const config = readFollowupEmailConfig(process.env);
      if (config.status === "ready") {
        if (!isValidGasNotificationId(n.id)) {
          emitGasEmailWarning({
            event: "application_email_skipped",
            reason: "invalid_notification_id",
          });
          return;
        }
        if (!isValidApplicationStatusContext(context)) {
          emitGasEmailWarning({
            event: "application_email_skipped",
            reason: "invalid_context",
          });
          return;
        }
        const recipient = isEligibleFollowupRecipient(n.user);
        if (!recipient.ok) {
          emitGasEmailWarning({
            event: "application_email_skipped",
            reason: recipient.reason,
          });
          return;
        }

        // Preferred durable queue path when applicationId is supplied or job already exists.
        const existingJob = await db.applicationEmailJob.findUnique({
          where: { notificationId: n.id },
          select: { id: true, state: true },
        });
        if (existingJob) {
          if (existingJob.state === "QUEUED") {
            await processApplicationEmailQueue(db, {
              config,
              onlyJobId: existingJob.id,
              limit: 1,
            });
          }
          return;
        }
        if (context.applicationId) {
          const enqueued = await enqueueApplicationEmailJob(db, {
            notificationId: n.id,
            applicationId: context.applicationId,
            userId: n.user.id,
            status: context.status,
          });
          if (!enqueued.queued) {
            if (enqueued.reason) {
              emitGasEmailWarning({
                event: "application_email_skipped",
                reason: enqueued.reason,
              });
            }
            return;
          }
          if (enqueued.jobId) {
            await processApplicationEmailQueue(db, {
              config,
              onlyJobId: enqueued.jobId,
              limit: 1,
            });
          }
          return;
        }

        // Backward-compatible direct path when applicationId is omitted.
        const claimId = `${APPLICATION_EMAIL_CLAIM_PREFIX}${n.id}`;
        const now = new Date();
        const cutoff = new Date(
          now.getTime() - APPLICATION_EMAIL_NORMAL_INTERVAL_MS,
        );
        let claimed = false;
        let skipReason:
          | "user_opted_out"
          | "already_claimed"
          | "claim_unavailable"
          | null = null;
        try {
          await db.$transaction(async (tx) => {
            const pref = await tx.applicationEmailPreference.findUnique({
              where: { userId: n.user.id },
              select: {
                enabled: true,
                verifiedAt: true,
                verifiedEmailHash: true,
              },
            });
            if (
              !resolveApplicationEmailPreference(n.user.id, n.user.email, pref)
                .enabled
            ) {
              skipReason = "user_opted_out";
              return;
            }
            if (!isUrgentApplicationEmailStatus(context.status)) {
              const expectedEmailHash = computeEmailBindingHash(
                n.user.id,
                n.user.email,
              );
              await tx.applicationEmailPreference.upsert({
                where: { userId: n.user.id },
                create: {
                  userId: n.user.id,
                  enabled: true,
                  verifiedAt: null,
                  verifiedEmailHash: null,
                  lastNormalEmailAt: null,
                },
                update: {},
              });
              const slot = await tx.applicationEmailPreference.updateMany({
                where: {
                  userId: n.user.id,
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
                skipReason = "already_claimed";
                return;
              }
            }
            await tx.auditLog.create({
              data: {
                id: claimId,
                actorId: null,
                entity: EMAIL_CLAIM_ENTITY,
                entityId: n.id,
                action: "CLAIMED",
                meta: "{}",
              },
            });
            claimed = true;
          });
        } catch (error) {
          if (isUniqueConstraintError(error)) {
            skipReason = "already_claimed";
          } else {
            skipReason = "claim_unavailable";
          }
        }
        if (!claimed) {
          if (skipReason === "claim_unavailable") {
            emitGasEmailWarning({
              event: "application_email_failed",
              reason: "claim_unavailable",
            });
          } else {
            emitGasEmailWarning({
              event: "application_email_skipped",
              reason: skipReason ?? "already_claimed",
            });
          }
          return;
        }

        let delivered = false;
        try {
          const result = await sendApplicationStatusEmail({
            config,
            notificationId: n.id,
            user: n.user,
            context,
            format: readApplicationEmailFormat(process.env),
          });
          delivered = result.ok;
        } catch {
          emitGasEmailWarning({
            event: "application_email_failed",
            reason: "delivery_error",
          });
        }

        await db.auditLog
          .updateMany({
            where: { id: claimId, entity: EMAIL_CLAIM_ENTITY },
            data: { action: delivered ? "SENT" : "UNCONFIRMED" },
          })
          .catch(() => {});
        return;
      }
      if (config.status !== "unconfigured") {
        emitGasEmailWarning({
          event: "application_email_skipped",
          reason: config.status,
        });
        return;
      }
    }
    await writeOutboxCopy(n);
  },
};

export async function removeOutboxCopy(id: string) {
  if (!/^[a-zA-Z0-9_-]+$/.test(id)) throw Error("Invalid notification");
  try {
    await unlink(
      path.resolve(process.env.PAW_DATA_DIR || ".data", "outbox", id + ".json"),
    );
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== "ENOENT") throw error;
  }
}
