import { mkdir, writeFile, unlink } from "node:fs/promises";
import path from "node:path";
import type { Prisma } from "@prisma/client";
import {
  emitFollowupEmailWarning,
  readFollowupEmailConfig,
  sendFollowupReminderEmail,
  type FollowupReminderEmailContext,
} from "./followup-email";

export type { FollowupReminderEmailContext };

export async function notify(
  tx: Prisma.TransactionClient,
  userId: string,
  title: string,
  message: string,
) {
  return tx.notification.create({ data: { userId, title, message } });
}

export interface MailProvider {
  deliver(id: string, context?: FollowupReminderEmailContext): Promise<void>;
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
