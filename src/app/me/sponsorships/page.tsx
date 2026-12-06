import { supplyText, shelterText } from "@/lib/supply-display";
import { pageTitle } from "@/server/pageTitle";
export const generateMetadata = pageTitle("我的認購", "My pledges");
import Link from "next/link";
import { language } from "@/server/language";
import { requireUser } from "@/server/session";
import { db } from "@/server/db";
import { Feedback, RecordRow, type Query } from "../../sponsorship/ui";
export default async function Page({ searchParams }: Query) {
  const u = await requireUser(),
    t = await language();
  const rows = await db.supplyPledge.findMany({
    where: { userId: u.id },
    include: {
      need: { include: { shelter: { select: { name: true, isDemo: true } } } },
    },
    orderBy: { createdAt: "desc" },
  });
  return (
    <div className="pm-panel supplies">
      <h1>{t("我的認購", "My pledges")}</h1>
      <Link href="/sponsorship">{t("企業認購", "Corporate Sponsorship")}</Link>
      <Feedback t={t} q={await searchParams} />
      {!rows.length && <p>{t("尚無認購紀錄", "No pledges yet")}</p>}
      {rows.map((p) => (
        <article key={p.id}>
          <h2>{supplyText(t, p.needId, p.need.item)}</h2>
          <p>
            {shelterText(t, p.need.shelter)}{" "}
            {p.need.shelter.isDemo && t("示範，勿寄送", "Demo, do not ship")} ·{" "}
            {p.need.specification}
          </p>
          <RecordRow t={t} p={p} unit={p.need.unit} />
        </article>
      ))}
    </div>
  );
}
