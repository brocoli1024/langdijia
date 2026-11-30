import { db } from "@/server/db";
import { currentUser } from "@/server/session";
import { sameOrigin } from "@/server/discovery";
import { z } from "zod";
const update = z.discriminatedUnion("action", [
  z.object({ action: z.literal("reset") }),
  z.object({ action: z.literal("personalization"), enabled: z.boolean() }),
]);
export async function GET() {
  const u = await currentUser();
  if (!u) return Response.json({}, { status: 401 });
  return Response.json(
    await db.preferenceProfile.findUnique({ where: { userId: u.id } }),
    { headers: { "Cache-Control": "private, no-store" } },
  );
}
export async function POST(r: Request) {
  if (!sameOrigin(r)) return new Response(null, { status: 403 });
  const u = await currentUser();
  if (!u) return new Response(null, { status: 401 });
  const body = update.safeParse(await r.json().catch(() => null));
  if (!body.success) return new Response(null, { status: 400 });
  const v = body.data;
  await db.$transaction(async (tx) => {
    const data =
      v.action === "reset"
        ? { resetAt: new Date(), weights: "{}", swipeCount: 0 }
        : { personalizationEnabled: v.enabled };
    await tx.preferenceProfile.upsert({
      where: { userId: u.id },
      create: { userId: u.id, ...data },
      update: data,
    });
    await tx.auditLog.create({
      data: {
        actorId: u.id,
        entity: "PreferenceProfile",
        entityId: u.id,
        action:
          v.action === "reset"
            ? "PREFERENCE_RESET"
            : v.enabled
              ? "PERSONALIZATION_ON"
              : "PERSONALIZATION_OFF",
      },
    });
  });
  return Response.json({ ok: true });
}
