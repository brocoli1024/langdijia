import type { Prisma } from "@prisma/client";
import { db } from "./db";
export async function preferenceWindows(
  userId: string,
  tx: Prisma.TransactionClient = db,
) {
  const changes = await tx.auditLog.findMany({
    where: {
      entity: "PreferenceProfile",
      entityId: userId,
      action: { in: ["PERSONALIZATION_ON", "PERSONALIZATION_OFF"] },
    },
    orderBy: [{ createdAt: "asc" }, { id: "asc" }],
    select: { createdAt: true, action: true },
  });
  const windows: { gte?: Date; lt?: Date }[] = [];
  let start: Date | undefined;
  let enabled = true;
  for (const change of changes) {
    const next = change.action === "PERSONALIZATION_ON";
    if (next === enabled) continue;
    if (enabled) windows.push({ gte: start, lt: change.createdAt });
    else start = change.createdAt;
    enabled = next;
  }
  if (enabled) windows.push({ gte: start });
  return windows;
}
export function inWindows(time: Date, windows: { gte?: Date; lt?: Date }[]) {
  return windows.some(
    (w) => (!w.gte || time >= w.gte) && (!w.lt || time < w.lt),
  );
}
