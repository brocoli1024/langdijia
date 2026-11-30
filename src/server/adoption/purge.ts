import type { PrismaClient } from "@prisma/client";
import { retentionCutoff } from "../../lib/adoption/retention";
import { storage } from "./attachments";

export async function purgeExpiredApplications(
  db: PrismaClient,
  now = new Date(),
) {
  const cutoff = retentionCutoff(
    now,
    Number(process.env.APPLICATION_RETENTION_DAYS || 180),
  );
  const where = {
    status: { in: ["REJECTED", "WITHDRAWN"] },
    decidedAt: { lte: cutoff },
    userId: { not: null },
  };
  const rows = await db.adoptionApplication.findMany({
    where,
    select: { id: true, attachments: true },
  });
  for (const row of rows) {
    for (const a of row.attachments)
      try {
        await storage.remove(a.storageKey);
      } catch (error) {
        if ((error as NodeJS.ErrnoException).code !== "ENOENT") throw error;
      }
    await db.$transaction(async (tx) => {
      await tx.applicationAttachment.deleteMany({
        where: { applicationId: row.id },
      });
      await tx.adoptionApplication.updateMany({
        where: { ...where, id: row.id },
        data: {
          userId: null,
          answers: "{}",
          reviewerNote: null,
          decisionReason: null,
          suitabilityScore: 0,
          scoreBreakdown: "{}",
          flags: "[]",
        },
      });
      await tx.auditLog.updateMany({
        where: { entity: "application", entityId: row.id },
        data: { actorId: null },
      });
    });
  }
}
