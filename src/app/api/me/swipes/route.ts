import { db } from "@/server/db";
import { currentUser } from "@/server/session";
import { sameOrigin } from "@/server/discovery";
export async function DELETE(r: Request) {
  if (!sameOrigin(r)) return new Response(null, { status: 403 });
  const u = await currentUser();
  if (!u) return new Response(null, { status: 401 });
  await db.$transaction([
    db.swipeEvent.deleteMany({ where: { userId: u.id } }),
    db.impression.deleteMany({ where: { userId: u.id } }),
    db.preferenceProfile.updateMany({
      where: { userId: u.id },
      data: { weights: "{}", swipeCount: 0, resetAt: new Date() },
    }),
  ]);
  return Response.json({ ok: true });
}
