import { supplyText, shelterText } from "@/lib/supply-display";
import { pageTitle } from "@/server/pageTitle";
export const generateMetadata = pageTitle("企業認購", "Corporate Sponsorship");
import Link from "next/link";
import { language } from "@/server/language";
import { publicNeeds, totals } from "@/server/supply-needs";
import { Category, Summary, type Query } from "./ui";
export default async function Page({ searchParams }: Query) {
  const q = await searchParams,
    t = await language(),
    all = await publicNeeds();
  const rows = all.filter(
    (n) =>
      (!q.shelterId || q.shelterId === n.shelterId) &&
      (!q.category || q.category === n.category) &&
      (!q.available || q.available === (totals(n).available ? "yes" : "no")),
  );
  return (
    <div className="pm-panel supplies">
      <h1>{t("企業認購", "Corporate Sponsorship")}</h1>
      <p>
        {t(
          "依收容所需求提供實物，自行安排交付。平台不扣款、不開立付款收據。分批交付請分筆認購。",
          "Arrange delivery of goods directly. No charges or payment receipts. Submit a separate pledge for each shipment.",
        )}
      </p>
      <Link href="/me/sponsorships">{t("我的認購", "My pledges")}</Link>
      <form className="filters">
        <label>
          {t("收容所", "Shelter")}
          <select name="shelterId" defaultValue={q.shelterId}>
            <option value="">{t("全部", "All")}</option>
            {[
              ...new Map(
                all.map((n) => [n.shelterId, shelterText(t, n.shelter)]),
              ),
            ].map(([id, name]) => (
              <option key={id} value={id}>
                {name}
              </option>
            ))}
          </select>
        </label>
        <Category t={t} all value={q.category} />
        <label>
          {t("認購狀態", "Availability")}
          <select name="available" defaultValue={q.available}>
            <option value="">{t("全部", "All")}</option>
            <option value="yes">{t("可認購", "Available")}</option>
            <option value="no">{t("停止接受", "Unavailable")}</option>
          </select>
        </label>
        <button>{t("篩選", "Filter")}</button>
      </form>
      {!rows.length && <p>{t("沒有符合條件的需求", "No matching needs")}</p>}
      {rows.map((n) => (
        <article key={n.id}>
          <p>
            {shelterText(t, n.shelter)}{" "}
            {n.shelter.isDemo && t("（示範）", "(Demo)")}
          </p>
          <h2>{supplyText(t, n.id, n.item)}</h2>
          <Summary t={t} n={n} />
          <Link href={"/sponsorship/" + n.id}>
            {t("查看需求與認購", "View details and pledge")} ·{" "}
            {supplyText(t, n.id, n.item)}
          </Link>
        </article>
      ))}
    </div>
  );
}
