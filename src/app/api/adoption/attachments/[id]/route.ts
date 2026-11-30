import { currentUser } from "@/server/session";
import { db } from "@/server/db";
import { canReview } from "@/lib/adoption/state";
import { storage } from "@/server/adoption/attachments";
export async function GET(
  _: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  const u = await currentUser();
  if (!u) return new Response(null, { status: 401 });
  const { id } = await params;
  const a = await db.applicationAttachment.findUnique({
    where: { id },
    include: { application: { include: { pet: true } } },
  });
  if (
    !a ||
    (a.application.userId !== u.id &&
      (a.application.status === "DRAFT" ||
        !canReview(u, a.application.pet.shelterId)))
  )
    return new Response(null, { status: 404 });
  return new Response(new Uint8Array(await storage.read(a.storageKey)), {
    headers: {
      "Content-Type": "image/webp",
      "Cache-Control": "private, no-store",
      "X-Content-Type-Options": "nosniff",
    },
  });
}
