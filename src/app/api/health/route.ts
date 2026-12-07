import { db } from "@/server/db";
export async function GET() {
  try {
    await db.recoveryCode.findFirst({ select: { userId: true } });
    return Response.json({ status: "ok" });
  } catch {
    return Response.json({ status: "unavailable" }, { status: 503 });
  }
}
