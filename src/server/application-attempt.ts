import type { Prisma } from "@prisma/client";
import { createHash } from "node:crypto";
export const latestAttempt = [
  { createdAt: "desc" as const },
  { id: "desc" as const },
];
export function attemptId(
  user: string,
  pet: string,
  last: { id: string; status: string } | null,
) {
  if (last?.status === "DRAFT") return last.id;
  if (last && !["REJECTED", "WITHDRAWN"].includes(last.status)) return null;
  return createHash("sha256")
    .update(JSON.stringify(last ? [user, pet, last.id] : [user, pet]))
    .digest("hex");
}

export async function writableAttempt(
  db: Prisma.TransactionClient,
  user: string,
  pet: string,
  last: { id: string; status: string } | null,
) {
  let id = attemptId(user, pet, last);
  if (last?.status === "DRAFT") return id;
  // Anonymized historical records keep their IDs after the user link is removed.
  while (id && (await db.adoptionApplication.count({ where: { id } })))
    id = attemptId(user, pet, { id, status: "WITHDRAWN" });
  return id;
}
