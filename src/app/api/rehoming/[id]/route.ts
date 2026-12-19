import { db } from "@/server/db";
import { currentUser } from "@/server/session";
export async function GET(
  req: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  const { id } = await params;
  const item = await db.rehomeMedia.findUnique({
    where: { id },
    select: {
      listing: {
        select: {
          ownerId: true,
          status: true,
          pet: { select: { status: true, moderationStatus: true } },
        },
      },
    },
  });
  if (!item) return new Response(null, { status: 404 });
  const r = item.listing;
  if (
    r.status !== "PUBLISHED" ||
    r.pet?.moderationStatus !== "VISIBLE" ||
    !["AVAILABLE", "PENDING"].includes(r.pet?.status || "")
  ) {
    const u = await currentUser();
    if (!u || (u.id !== r.ownerId && u.role !== "ADMIN"))
      return new Response(null, { status: 404 });
  }
  const m = await db.rehomeMedia.findUniqueOrThrow({ where: { id } });
  const bytes = new Uint8Array(m.bytes),
    headers = new Headers({
      "Content-Type": m.mime,
      "Cache-Control": "private,no-store",
      "X-Content-Type-Options": "nosniff",
      "Accept-Ranges": "bytes",
    });
  const range = req.headers.get("range")?.match(/^bytes=(\d+)-(\d*)$/);
  if (range) {
    const start = Number(range[1]),
      end = Math.min(bytes.length - 1, range[2] ? Number(range[2]) : Infinity);
    if (start > end) return new Response(null, { status: 416 });
    headers.set(
      "Content-Range",
      "bytes " + start + "-" + end + "/" + bytes.length,
    );
    return new Response(bytes.slice(start, end + 1), { status: 206, headers });
  }
  return new Response(bytes, { headers });
}
