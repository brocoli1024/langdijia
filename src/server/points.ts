import { db } from "./db";
import { Prisma } from "@prisma/client";
import {
  dayKey,
  dayStart,
  availableReward,
  badges,
  streak,
} from "@/lib/points";
type Tx = Prisma.TransactionClient;
export async function credit(
  tx: Tx,
  userId: string,
  petId: string,
  reason: string,
  ref: string,
  reward: number,
  now: Date,
) {
  const key = userId + ":" + reason + ":" + ref;
  const existing = await tx.pointLedger.findUnique({
    where: { idempotencyKey: key },
  });
  if (existing) return 0;
  const total = await tx.pointLedger.aggregate({
    where: { userId, createdAt: { gte: dayStart(now) } },
    _sum: { delta: true },
  });
  const delta = availableReward(
    reward,
    total._sum.delta || 0,
    Number(process.env.DAILY_POINT_CAP) || 200,
  );
  if (!delta) return 0;
  await tx.pointLedger.create({
    data: {
      userId,
      petId,
      delta,
      reason,
      refType: reason === "game" ? "GAME" : "TASK",
      refId: ref,
      idempotencyKey: key,
    },
  });
  const history = await tx.taskCompletion.findMany({
    where: { userId, task: { key: "daily_checkin" } },
    select: { dayKey: true },
  });
  const all = await tx.pointLedger.aggregate({
    where: { userId },
    _sum: { delta: true },
  });
  for (const badgeKey of badges(
    history.length,
    streak(
      history.map((r) => r.dayKey),
      dayKey(now),
    ),
    all._sum.delta || 0,
  )) {
    await tx.userBadge.upsert({
      where: { userId_badgeKey: { userId, badgeKey } },
      create: { userId, badgeKey },
      update: {},
    });
  }
  return delta;
}
export function dailyQuestions<T>(questions: T[], today: string) {
  if (!questions.length) return [];
  const offset =
    (Math.floor(Date.parse(today) / 86400000) * 3) % questions.length;
  return Array.from(
    { length: Math.min(3, questions.length) },
    (_, i) => questions[(offset + i) % questions.length],
  );
}
export async function claimTask(
  userId: string,
  petId: string,
  key: string,
  evidence = "",
  answer = -1,
) {
  const now = new Date(),
    day = dayKey(now);
  return db.$transaction(async (tx) => {
    const task = await tx.task.findFirst({ where: { key, active: true } });
    if (
      !task ||
      !(await tx.pet.findFirst({
        where: {
          id: petId,
          status: "AVAILABLE",
          moderationStatus: "VISIBLE",
          shelter: { disabledAt: null },
        },
      }))
    )
      return "unavailable";
    const count = await tx.taskCompletion.count({
      where: { userId, taskId: task.id, dayKey: day },
    });
    const limit = Math.max(1, task.dailyCap);
    if (count >= limit) return "claimed";
    let ref = day,
      reward = task.rewardPoints;
    switch (key) {
      case "daily_checkin": {
        const days = await tx.taskCompletion.findMany({
          where: { userId, taskId: task.id },
          select: { dayKey: true },
        });
        if (streak([...days.map((x) => x.dayKey), day], day) % 7 === 0)
          reward += 50;
        break;
      }
      case "swipe_10":
        if (
          (await tx.swipeEvent.count({
            where: { userId, createdAt: { gte: dayStart(now) }, undo: null },
          })) < 10
        )
          return "incomplete";
        break;
      case "complete_profile":
        if (
          !(await tx.lifestyleProfile.count({ where: { userId } })) &&
          !(await tx.preferenceProfile.count({
            where: { userId, swipeCount: { gte: 10 } },
          }))
        )
          return "incomplete";
        ref = "once";
        break;
      case "volunteer_pledge":
        if (!(await tx.volunteerPledge.count({ where: { userId } })))
          return "incomplete";
        ref = "once";
        break;
      case "donate_any": {
        const monday = new Date(day + "T00:00:00Z");
        monday.setUTCDate(monday.getUTCDate() - ((monday.getUTCDay() + 6) % 7));
        ref = monday.toISOString().slice(0, 10);
        if (
          !(await tx.donation.count({
            where: {
              userId,
              status: "PAID",
              createdAt: { gte: new Date(ref + "T00:00:00+08:00") },
            },
          }))
        )
          return "incomplete";
        break;
      }
      case "care_quiz": {
        const qs = dailyQuestions(
          await tx.quizQuestion.findMany({ orderBy: { id: "asc" } }),
          day,
        );
        const q = qs.find((x) => x.id === evidence);
        if (
          !q ||
          !Number.isInteger(answer) ||
          answer < 0 ||
          answer >= JSON.parse(q.options).length
        )
          return "incomplete";
        ref = day + ":" + q.id;
        reward = answer === q.answerIndex ? reward : 0;
        break;
      }
      case "share_pet":
      case "read_guide": {
        const log = await tx.auditLog.findFirst({
          where: {
            actorId: userId,
            action: key,
            entityId: evidence,
            ...(key === "share_pet"
              ? { createdAt: { gte: dayStart(now) } }
              : {}),
          },
        });
        if (!log) return "incomplete";
        ref = (key === "share_pet" ? day + ":" : "") + evidence;
        break;
      }
      default:
        return "unavailable";
    }
    const idempotencyKey = userId + ":" + key + ":" + ref;
    if (await tx.taskCompletion.findUnique({ where: { idempotencyKey } }))
      return "claimed";
    await tx.taskCompletion.create({
      data: { userId, petId, taskId: task.id, dayKey: day, idempotencyKey },
    });
    const awarded = await credit(tx, userId, petId, key, ref, reward, now);
    return reward === 0 ? "wrong" : awarded ? "earned" : "limit";
  });
}
