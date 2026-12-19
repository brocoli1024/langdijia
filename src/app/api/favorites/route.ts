import { db } from "@/server/db";
import { owner, sameOrigin } from "@/server/discovery";
import { z } from "zod";
export async function POST(r: Request) {
  if (!sameOrigin(r)) return new Response(null, { status: 403 });
  const v = z
    .object({ petId: z.string().min(1).max(100), save: z.boolean() })
    .safeParse(await r.json().catch(() => null));
  if (!v.success) return new Response(null, { status: 400 });
  const who = await owner(),
    { petId, save } = v.data;
  if (save) {
    if (
      !(await db.pet.findFirst({
        where: {
          id: petId,
          moderationStatus: "VISIBLE",
          shelter: { disabledAt: null },
        },
        select: { id: true },
      }))
    )
      return new Response(null, { status: 404 });
    await db.favorite.upsert({
      where: who.userId
        ? { userId_petId: { userId: who.userId, petId } }
        : { anonId_petId: { anonId: who.anonId!, petId } },
      create: { ...who, petId },
      update: {},
    });
  } else {
    if (
      !(await db.pet.findUnique({ where: { id: petId }, select: { id: true } }))
    )
      return new Response(null, { status: 404 });
    await db.favorite.deleteMany({ where: { ...who, petId } });
  }
  return Response.json({ saved: save });
}
