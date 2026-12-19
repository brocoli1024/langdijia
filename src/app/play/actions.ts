"use server";
import { guideSlugs } from "@/features/guides/articles";
import { requireUser, currentUser } from "@/server/session";
import { claimTask, credit } from "@/server/points";
import { db } from "@/server/db";
import { allow } from "@/server/rate";
import { z } from "zod";
import { redirect } from "next/navigation";
import { randomUUID } from "node:crypto";
import { verifyGame } from "@/lib/points";
export async function claim(f: FormData) {
  const u = await requireUser();
  if (!allow("task:" + u.id, 30)) redirect("/play?result=limit");
  const p = z
    .object({ petId: z.string().min(1), key: z.string().max(40) })
    .parse(Object.fromEntries(f));
  const result = await claimTask(
    u.id,
    p.petId,
    p.key,
    String(f.get("evidence") || ""),
    Number(f.get("answer") || -1),
  );
  redirect(
    "/play?result=" +
      result +
      "&petId=" +
      encodeURIComponent(p.petId) +
      (p.key === "care_quiz"
        ? "&quiz=" +
          encodeURIComponent(String(f.get("evidence"))) +
          "#quiz-" +
          encodeURIComponent(String(f.get("evidence")))
        : ""),
  );
}
export async function startGame(game: string) {
  const u = await requireUser();
  if (
    !["catch", "memory-3", "memory-5", "memory-8"].includes(game) ||
    !allow("start:" + u.id, 12)
  )
    throw Error("請稍後再試");
  const session = await db.gameSession.create({
    data: { game, seed: randomUUID(), userId: u.id },
  });
  return {
    id: session.id,
    seed: session.seed,
    started: session.startedAt.getTime(),
  };
}
export async function abandonGame(id: string) {
  const u = await requireUser();
  await db.gameSession.updateMany({
    where: { id, userId: u.id, endedAt: null },
    data: { endedAt: new Date(), valid: false, verifiedScore: 0 },
  });
}
export async function finishGame(
  id: string,
  petId: string,
  events: { at: number; v: number }[],
) {
  const u = await requireUser();
  const list = z
    .array(
      z.object({
        at: z.number().int().nonnegative(),
        v: z.number().int().nonnegative(),
      }),
    )
    .max(1600)
    .parse(events);
  if (!allow("game:" + u.id, 15)) return 0;
  return db.$transaction(async (tx) => {
    const s = await tx.gameSession.findFirst({
      where: { id, userId: u.id, endedAt: null },
    });
    if (
      !s ||
      !(await tx.pet.count({
        where: {
          id: petId,
          status: "AVAILABLE",
          moderationStatus: "VISIBLE",
          shelter: { disabledAt: null },
        },
      }))
    )
      return 0;
    const now = new Date(),
      v = verifyGame(
        s.game,
        s.seed,
        list,
        now.getTime() - s.startedAt.getTime(),
      );
    const changed = await tx.gameSession.updateMany({
      where: { id, endedAt: null },
      data: { endedAt: now, valid: v.valid, verifiedScore: v.score },
    });
    return v.valid && changed.count
      ? credit(tx, u.id, petId, "game", id, v.reward, now)
      : 0;
  });
}
export async function evidence(
  action: "read_start" | "read_guide" | "share_pet",
  id: string,
) {
  const u = await currentUser();
  if (
    !u ||
    !allow("evidence:" + u.id, 40) ||
    typeof id !== "string" ||
    id.length > 90
  )
    return;
  if (action !== "share_pet" && !guideSlugs.includes(id)) return;
  if (action === "share_pet") {
    if (
      !(await db.pet.count({
        where: {
          id,
          moderationStatus: "VISIBLE",
          shelter: { disabledAt: null },
        },
      }))
    )
      return;
  } else if (action === "read_guide") {
    const timer = await db.auditLog.findFirst({
      where: { actorId: u.id, action: "read_start", entityId: id },
      orderBy: { createdAt: "desc" },
    });
    if (!timer || Date.now() - timer.createdAt.getTime() < 20000) return;
  } else if (action !== "read_start") return;
  await db.auditLog.create({
    data: { actorId: u.id, action, entity: "Activity", entityId: id },
  });
  return true;
}
export async function board(f: FormData) {
  const u = await requireUser();
  await db.user.update({
    where: { id: u.id },
    data: {
      leaderboardOptIn: f.has("opt"),
      nickname: String(f.get("nickname") || "毛孩夥伴").slice(0, 40),
    },
  });
  redirect("/play");
}
