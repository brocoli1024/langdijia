import { ZodError } from "zod";
import { staff } from "@/server/staff";
import { getReport } from "@/server/followup-report";
import { buildWorkbook } from "@/server/followup-workbook";
import { formLocale } from "@/features/forms/locale";
export const runtime = "nodejs";
export async function GET(request: Request) {
  const actor = await staff();
  const locale = await formLocale();
  const headers = { "Cache-Control": "private, no-store" };
  try {
    const report = await getReport(
      actor,
      Object.fromEntries(new URL(request.url).searchParams),
    );
    const bytes = await buildWorkbook(report, locale);
    return new Response(new Uint8Array(bytes), {
      headers: {
        ...headers,
        "Content-Type":
          "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        "Content-Disposition":
          'attachment; filename="followups-' + report.filters.month + '.xlsx"',
      },
    });
  } catch (error) {
    if (error instanceof ZodError)
      return new Response(
        locale === "en" ? "Invalid filters" : "篩選條件無效",
        { status: 400, headers },
      );
    throw error;
  }
}
