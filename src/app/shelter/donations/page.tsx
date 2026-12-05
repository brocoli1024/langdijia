import { recordLabel } from "@/server/recordLabel";
import { pageTitle } from "@/server/pageTitle";
import { shelterLabels } from "@/features/shelter/labels";
import Link from "next/link";
import { staff } from "@/server/staff";
import { db } from "@/server/db";
import { usage, approveMessage } from "../actions";
export default async function Donations({
  searchParams,
}: {
  searchParams: Promise<{ error?: string; saved?: string }>;
}) {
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
      {(await searchParams).saved && <p role="status">{m.received}</p>}
      <Link href={"/funds/" + u.shelterId}>{m.publicFunds}</Link> ·{" "}
      <a href="/shelter/donations/csv">{m.csv}</a>
      {rows.map((row) => (
        <article key={row.id}>
          <p>
            {row.donation.suspicious && m.flagged + " · "}
            {row.donation.receiptNo} · NT$ {row.amount}
          </p>
          {row.donation.isPublic &&
            row.donation.message &&
            !row.donation.messageApproved && (
              <form action={approveMessage}>
                <input type="hidden" name="id" value={row.donationId} />
                <p>{row.donation.message}</p>
                <button>{m.approve}</button>
              </form>
            )}
        </article>
      ))}
      <h2>{m.spending}</h2>
      <form action={usage}>
        <label>
          {m.amount}
          <input type="number" min="1" name="amount" required />
        </label>
        <label>
          {m.purpose}
          <input name="purpose" maxLength={300} required />
        </label>
        {(await searchParams).error && <p role="alert">{m.problem}</p>}
        <label>
          {m.receipt}
          <input
            type="file"
            name="receipt"
            accept="image/webp,image/jpeg,image/png"
          />
        </label>
        <button>{m.record}</button>
      </form>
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

export const generateMetadata = pageTitle("捐款管理", "Shelter donations");
