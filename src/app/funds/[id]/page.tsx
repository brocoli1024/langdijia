import { recordLabel } from "@/server/recordLabel";
import { pageTitle } from "@/server/pageTitle";
import { shelterLabels } from "@/features/shelter/labels";
import { FundChart } from "@/components/FundChart";
import { db } from "@/server/db";
import { publicShelterFilter } from "@/server/shelter-filter";
import { notFound } from "next/navigation";
export default async function Funds({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const localize = await recordLabel();
  const { m } = await shelterLabels();
  const id = (await params).id;
  const s = await db.shelter.findFirst({
    where: { id, ...publicShelterFilter },
    include: { fundUsages: true, allocations: true },
  });
  if (!s) notFound();
  const total = s.allocations.reduce((a, v) => a + v.amount, 0);
  return (
    <section className="pm-panel">
      <h1>
        {localize(s.name)} · {m.funds}
      </h1>
      <p>
        {m.demo} · {m.income} NT$ {total}
      </p>
      <FundChart
        incomeLabel={m.income}
        expenseLabel={m.spent}
        income={total}
        spent={s.fundUsages.reduce((n, v) => n + v.amount, 0)}
      />
      <h2>{m.usage}</h2>
      {s.fundUsages.length ? (
        s.fundUsages.map((row) => (
          <p key={row.id}>
            {localize(row.purpose)} · NT$ {row.amount}
          </p>
        ))
      ) : (
        <p>{m.noUsage}</p>
      )}
    </section>
  );
}

export const generateMetadata = pageTitle("募款專案", "Fundraiser");
