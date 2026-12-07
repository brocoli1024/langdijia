import { mkdir, writeFile, unlink } from "node:fs/promises";
import path from "node:path";
import type { Prisma } from "@prisma/client";
export async function notify(
  tx: Prisma.TransactionClient,
  userId: string,
  title: string,
  message: string,
) {
  return tx.notification.create({ data: { userId, title, message } });
}
export interface MailProvider {
  deliver(id: string): Promise<void>;
}
export const mail: MailProvider = {
  async deliver(id) {
    const { db } = await import("../db");
    const n = await db.notification.findUnique({
      where: { id },
      include: { user: { select: { email: true } } },
    });
    if (!n) return;
    const directory = path.resolve(
      process.env.PAW_DATA_DIR || ".data",
      "outbox",
    );
    await mkdir(directory, { recursive: true });
    await writeFile(
      path.join(directory, n.id + ".json"),
      JSON.stringify({
        to: n.user.email,
        subject: n.title,
        message: n.message,
      }),
      { mode: 0o600 },
    );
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
