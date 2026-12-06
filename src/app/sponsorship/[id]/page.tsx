import { supplyText, shelterText } from "@/lib/supply-display";
import { pageTitle } from "@/server/pageTitle";
export const generateMetadata = pageTitle("物資認購", "Pledge supplies");
import { randomUUID } from "node:crypto";
import Link from "next/link";
import { notFound } from "next/navigation";
import { language } from "@/server/language";
import { currentUser } from "@/server/session";
import { publicNeeds, totals } from "@/server/supply-needs";
import { db } from "@/server/db";
import { Summary, Feedback, type Query } from "../ui";
import { submit } from "../actions";
export default async function Page({
  params,
  searchParams,
}: Query & { params: Promise<{ id: string }> }) {
  const [n] = await publicNeeds(undefined, undefined, (await params).id);
  if (!n) notFound();
  const t = await language(),
    u = await currentUser(),
    s = totals(n);
  const names = await db.supplyPledge.findMany({
    where: { needId: n.id, publicName: true, status: { not: "CANCELLED" } },
    select: { company: true },
    distinct: ["company"],
  });
  return (
    <div className="pm-panel narrow supplies">
      <Link href="/sponsorship">{t("企業認購", "Corporate Sponsorship")}</Link>
      <h1>{supplyText(t, n.id, n.item)}</h1>
      <p>{shelterText(t, n.shelter)}</p>
      <Summary t={t} n={n} />
      <h2>{t("交付說明", "Delivery")}</h2>
      <p>{supplyText(t, n.id, n.delivery)}</p>
      {names.length > 0 && (
        <p>
          {t("認購企業", "Sponsors")} ·{" "}
          {names.map((x) => x.company).join(" / ")}
        </p>
      )}
      {n.shelter.isDemo && (
        <strong>
          {t(
            "示範需求，請填虛構資料，勿實際寄送。",
            "Demo only. Use fictional details and do not send goods.",
          )}
        </strong>
      )}
      <p>
        {t(
          "不扣款、不開立付款收據。分批寄送請分筆認購。",
          "No charges or payment receipts. Pledge separately for each shipment.",
        )}
      </p>
      <Feedback t={t} q={await searchParams} />
      {s.available &&
        (u?.role === "ADOPTER" ? (
          <form action={submit}>
            {Object.entries({
              needId: n.id,
              version: n.version,
              requestKey: randomUUID(),
            }).map(([k, v]) => (
              <input key={k} type="hidden" name={k} value={v} />
            ))}
            <label>
              {t("企業名稱", "Company")}
              <input name="company" required maxLength={100} />
            </label>
            <label>
              {t(
                "聯絡方式（僅本人與承辦機構可見）",
                "Contact details (visible only to you and the shelter)",
              )}
              <input name="contact" required maxLength={180} />
            </label>
            <label>
              {t("認購數量", "Quantity")} ({supplyText(t, n.id, n.unit)})
              <input
                name="quantity"
                type="number"
                min={1}
                max={s.remaining}
                required
              />
            </label>
            <label>
              <input type="checkbox" name="publicName" />
              {t("同意公開企業名稱", "Display company name publicly")}
            </label>
            <label>
              <input type="checkbox" name="confirmed" required />
              {t(
                "已確認規格、數量及交付方式",
                "I confirm the specifications, quantity and delivery arrangements",
              )}
            </label>
            <button name="op" value="reserve">
              {t("確認認購", "Confirm pledge")}
            </button>
          </form>
        ) : (
          <Link
            href={
              "/auth/login?next=" + encodeURIComponent("/sponsorship/" + n.id)
            }
          >
            {t(
              "請用會員帳號登入認購",
              "Sign in with a member account to pledge",
            )}
          </Link>
        ))}
    </div>
  );
}
