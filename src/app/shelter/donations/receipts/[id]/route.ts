import { staff } from "@/server/staff";
import { db } from "@/server/db";
import { storage } from "@/server/adoption/attachments";
export async function GET(
  _request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  const actor = await staff();
  const record = await db.fundUsage.findFirst({
    where: { id: (await params).id, shelterId: actor.shelterId },
  });
  if (!record?.receiptKey) return new Response(null, { status: 404 });
  return new Response(new Uint8Array(await storage.read(record.receiptKey)), {
    headers: {
      "Content-Type": "image/webp",
      "Cache-Control": "private, no-store",
    },
  });
}
