import { db } from "@/server/db";
import { currentUser } from "@/server/session";
import { visiblePhotos } from "@/server/photos";
import { storage } from "@/server/adoption/attachments";
export async function GET(
  request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  const user = await currentUser();
  const { id } = await params;
  const photo = await db.petUpdatePhoto.findFirst({
    where: { id, ...visiblePhotos(user) },
    select: { storageKey: true, thumbnailKey: true },
  });
  const headers = {
    "Cache-Control": "private, no-store",
    "X-Content-Type-Options": "nosniff",
  };
  if (!photo) return new Response(null, { status: 404, headers });
  const thumbnail = new URL(request.url).searchParams.get("size") === "thumb";
  try {
    const bytes = await storage.read(
      thumbnail ? photo.thumbnailKey : photo.storageKey,
    );
    return new Response(new Uint8Array(bytes), {
      headers: { ...headers, "Content-Type": "image/webp" },
    });
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT")
      return new Response(null, { status: 404, headers });
    throw error;
  }
}
