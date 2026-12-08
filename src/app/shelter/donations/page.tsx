import { recordLabel } from "@/server/recordLabel";
import { pageTitle } from "@/server/pageTitle";
import { shelterLabels } from "@/features/shelter/labels";
import Link from "next/link";
import { staff } from "@/server/staff";
import { db } from "@/server/db";
export default async function Donations() {
  const localize = await recordLabel();
  const { m } = await shelterLabels();
  const u = await staff(),
    rows = await db.donationAllocation.findMany({
      where: { shelterId: u.shelterId },
      include: { donation: true },
      orderBy: { donation: { createdAt: "desc" } },
      take: 100,
    });
  const records = await db.fundUsage.findMany({
    where: { shelterId: u.shelterId },
    orderBy: { createdAt: "desc" },
    take: 100,
  });
  return (
    <section className="pm-panel">
      <Link href="/shelter">{m.home}</Link>
      <h1>{m.management}</h1>
      <Link href={"/funds/" + u.shelterId}>{m.publicFunds}</Link> ·{" "}
      <a href="/shelter/donations/csv">{m.csv}</a>
      {rows.map((row) => (
        <article key={row.id}>
          <p>
            {row.donation.suspicious && m.flagged + " · "}
            {row.donation.receiptNo} · NT$ {row.amount}
          </p>
        </article>
      ))}
      <h2>{m.spending}</h2>
      {records.map((r) => (
        <p key={r.id}>
          {localize(r.purpose)} · NT$ {r.amount}{" "}
          {r.receiptKey && (
            <a href={"/shelter/donations/receipts/" + r.id}>{m.seeReceipt}</a>
          )}
        </p>
      ))}
    </section>
  );
}

export const generateMetadata = pageTitle("歷年捐款紀錄", "Shelter donations");
