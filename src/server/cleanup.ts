import { db } from "./db";
import { storage } from "./adoption/attachments";
import { removeOutboxCopy } from "./adoption/mail";
import { z } from "zod";
const cleanup = z.object({
  uploads: z.array(z.string()),
  notices: z.array(z.string()),
});
export async function clearPrivateFiles(id?: string) {
  const pending = await db.auditLog.findMany({
    where: { id, entity: "FileCleanup", action: "PENDING" },
    take: 100,
    orderBy: { createdAt: "asc" },
  });
  for (const row of pending) {
    const files = cleanup.parse(JSON.parse(row.meta));
    for (const key of files.uploads)
      try {
        await storage.remove(key);
      } catch (error) {
        if ((error as NodeJS.ErrnoException).code !== "ENOENT") throw error;
      }
    for (const notice of files.notices) await removeOutboxCopy(notice);
    await db.auditLog.update({
      where: { id: row.id },
      data: { action: "DONE", meta: "{}" },
    });
  }
  return pending.length;
}
