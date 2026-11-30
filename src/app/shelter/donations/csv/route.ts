import { staff } from "@/server/staff";
import { db } from "@/server/db";
export async function GET() {
  const u = await staff(),
    rows = await db.donationAllocation.findMany({
      where: { shelterId: u.shelterId },
      include: { donation: true },
    });
  return new Response(
    "\ufeffreceipt,amount,date\r\n" +
      rows
        .map((r) =>
          [
            r.donation.receiptNo,
            r.amount,
            r.donation.createdAt.toISOString(),
          ].join(","),
        )
        .join("\r\n"),
    {
      headers: {
        "Content-Type": "text/csv; charset=utf-8",
        "Content-Disposition": "attachment; filename=mock-donations.csv",
        "Cache-Control": "private, no-store",
      },
    },
  );
}
