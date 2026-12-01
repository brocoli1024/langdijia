import type { PrismaClient } from "@prisma/client";
import { open, seal } from "@/server/adoption/private-data";
import type { CareResponse } from "./grounded";
export async function saveQuestion(
  db: PrismaClient,
  userId: string,
  question: string,
  outcome: CareResponse,
) {
  await db.aftercareQuestion.create({
    data: { userId, question: seal(question), outcome: seal(outcome) },
  });
}
export async function privateHistory(db: PrismaClient, userId: string) {
  const rows = await db.aftercareQuestion.findMany({
    where: { userId },
    orderBy: [{ createdAt: "desc" }, { id: "desc" }],
    select: { id: true, createdAt: true, question: true, outcome: true },
  });
  return rows.map((r) => ({
    id: r.id,
    at: r.createdAt.toISOString(),
    question: open<string>(r.question),
    result: open<CareResponse>(r.outcome),
  }));
}
export async function forgetQuestion(
  db: PrismaClient,
  userId: string,
  id: string,
) {
  return db.aftercareQuestion.deleteMany({ where: { id, userId } });
}
