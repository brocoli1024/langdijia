import { z } from "zod";
import { createHash } from "node:crypto";
import { db } from "@/server/db";
import { owner, sameOrigin } from "@/server/discovery";
import { rebuildProfile } from "@/server/profiles";
import { allow } from "@/server/rate";
const payload = z.object({
  petId: z.string().min(1).max(100),
  action: z.enum(["LIKE", "PASS", "SUPERLIKE"]),
  source: z.enum(["ranked", "explore", "filter"]).default("ranked"),
  dwellMs: z.number().int().min(0).max(86400000),
  clientEventId: z.uuid(),
});
export async function POST(r: Request) {
  if (!sameOrigin(r))
    return Response.json({ error: "origin" }, { status: 403 });
  const data = payload.safeParse(await r.json().catch(() => null));
  if (!data.success) return Response.json({ error: "input" }, { status: 400 });
  const who = await owner(),
    key = who.userId ?? who.anonId;
  if (!allow("swipe:" + key, 120))
    return Response.json({ error: "rate" }, { status: 429 });
  const { clientEventId, ...event } = data.data,
    id = createHash("sha256")
      .update(key + ":" + clientEventId)
      .digest("hex");
  const result = await db.$transaction(async (tx) => {
    const prior = await tx.swipeEvent.findUnique({ where: { id } });
    if (prior)
      return prior.petId === event.petId && prior.action === event.action
        ? 200
        : 409;
    const pet = await tx.pet.findFirst({
      where: {
        id: event.petId,
        status: "AVAILABLE",
        moderationStatus: "VISIBLE",
        shelter: { disabledAt: null },
      },
    });
    if (!pet) return 404;
    await tx.swipeEvent.create({ data: { ...event, ...who, id } });
    if (who.userId) await rebuildProfile(who.userId, tx);
    return 201;
  });
  return Response.json({ id }, { status: result });
}
export async function DELETE(r: Request) {
  if (!sameOrigin(r))
    return Response.json({ error: "origin" }, { status: 403 });
  const id = z
    .string()
    .regex(/^[0-9a-f]{64}$/)
    .safeParse(new URL(r.url).searchParams.get("id"));
  if (!id.success) return Response.json({ error: "id" }, { status: 400 });
  const who = await owner();
  const status = await db.$transaction(async (tx) => {
    const latest = await tx.swipeEvent.findFirst({
      where: { ...who, undo: null },
      orderBy: [{ createdAt: "desc" }, { id: "desc" }],
    });
    if (latest?.id !== id.data) return 409;
    await tx.swipeUndo.create({ data: { eventId: latest.id } });
    if (who.userId) await rebuildProfile(who.userId, tx);
    return 200;
  });
  return Response.json({ ok: status === 200 }, { status });
}
