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
  isValidApplicationStatusContext,
  sendApplicationStatusEmail,
  type ApplicationStatusEmailContext,
} from "./application-email";

export type { FollowupReminderEmailContext, ApplicationStatusEmailContext };
export type NotificationEmailContext =
  | FollowupReminderEmailContext
  | ApplicationStatusEmailContext;

const EMAIL_CLAIM_ENTITY = "EmailDelivery";
const APPLICATION_EMAIL_CLAIM_PREFIX = "email_claim:application_status:";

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
            email: true,
            locale: true,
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

        const claimId = `${APPLICATION_EMAIL_CLAIM_PREFIX}${n.id}`;
        try {
          await db.auditLog.create({
            data: {
              id: claimId,
              actorId: null,
              entity: EMAIL_CLAIM_ENTITY,
              entityId: n.id,
              action: "CLAIMED",
              meta: "{}",
            },
          });
        } catch (error) {
          if (isUniqueConstraintError(error)) {
            emitGasEmailWarning({
              event: "application_email_skipped",
              reason: "already_claimed",
            });
            return;
          }
          emitGasEmailWarning({
            event: "application_email_failed",
            reason: "claim_unavailable",
          });
          return;
        }

        let delivered = false;
        try {
          const result = await sendApplicationStatusEmail({
            config,
            notificationId: n.id,
            user: n.user,
            context,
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
