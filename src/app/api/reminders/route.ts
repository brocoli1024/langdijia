import { authorizedReminder } from "@/server/reminder-auth";
import { scanReminders } from "@/server/followup-scheduler";
export async function POST(request: Request) {
  if (!(await authorizedReminder(request.headers.get("authorization"))))
    return new Response(null, { status: 403 });
  try {
    await scanReminders();
    return Response.json(
      { ok: true },
      { headers: { "Cache-Control": "no-store" } },
    );
  } catch {
    return new Response(null, { status: 503 });
  }
}
