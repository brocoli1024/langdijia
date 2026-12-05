import { recordLabel } from "@/server/recordLabel";
import { pageTitle } from "@/server/pageTitle";
import { db } from "@/server/db";
import { notFound } from "next/navigation";
import Link from "next/link";
import { language } from "@/server/language";
export default async function Receipt({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const localize = await recordLabel();
  const t = await language(),
    d = await db.donation.findUnique({
      where: { id: (await params).id },
      include: { allocations: { include: { shelter: true } } },
    });
  if (!d) notFound();
  return (
    <section className="pm-panel narrow">
      <h1>
        {d.status === "PAID"
          ? t("謝謝你的心意", "Thank you for your support")
          : t("付款未完成", "Payment incomplete")}
      </h1>
      <p>{t("示範收據，無效", "Demonstration receipt, invalid")}</p>
      <p>
        {d.receiptNo} ·{" "}
        {d.createdAt.toLocaleDateString("zh-TW", { timeZone: "Asia/Taipei" })}
      </p>
      <h2>NT$ {d.amount}</h2>
      {d.allocations.map((s) => (
        <p key={s.id}>
          {localize(s.shelter.name)} · NT$ {s.amount}
        </p>
      ))}
      <Link href={d.petId ? "/pets/" + d.petId : "/donate"}>
        {t("回到捐款對象", "Back to recipient")} →
      </Link>
    </section>
  );
}

export const generateMetadata = pageTitle("捐款結果", "Donation result");
