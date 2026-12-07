import { pageTitle } from "@/server/pageTitle";
import Link from "next/link";
import { requireUser } from "@/server/session";
import { erase } from "./actions";
import { language } from "@/server/language";
export default async function PrivacyCenter({
  searchParams,
}: {
  searchParams: Promise<{ error?: string }>;
}) {
  const user = await requireUser(),
    t = await language();
  const error = (await searchParams).error;
  return (
    <section className="pm-panel narrow">
      <h1>{t("我的隱私設定", "Privacy settings")}</h1>
      <p>
        {t("同意版本", "Consent version")} {user.consentVersion} ·{" "}
        {user.consentAt.toLocaleDateString("zh-TW", {
          timeZone: "Asia/Taipei",
        })}
      </p>
      <nav className="pm-links">
        <a href="/me/privacy/export">
          {t("下載我的資料（JSON）", "Download my data (JSON)")}
        </a>
        <Link href="/me/preferences">
          {t("管理滑卡與個人化", "Manage personalization")}
        </Link>
      </nav>
      <h2>{t("刪除帳號與個人資料", "Delete account and personal data")}</h2>
      {error === "active-listing" && (
        <p role="alert">
          {t(
            "請先撤回待審或刊登中的送養。已有申請時，請先處理案件或完成交接。",
            "Withdraw pending or published listings first. Resolve active applications or complete handoff.",
          )}{" "}
          <Link href="/rehome">{t("管理送養", "Manage listings")}</Link>
        </p>
      )}
      {error === "handoff" && (
        <p role="alert">
          {t(
            "請先與送養方處理尚未完成的交接。",
            "Resolve your pending handoff before deleting your account.",
          )}
        </p>
      )}
      <form action={erase}>
        <p>
          {t(
            "已結案的送養資料、附件與私人回報內容會移除。已交接案件保留去除帳號關聯的回報日期與狀況分類，供統計使用。",
            "Closed listings, attachments and private reports are removed. Completed handoffs retain dates and wellbeing categories for statistics without the account link.",
          )}
        </p>
        <p>
          {t(
            "這個動作無法復原。未寄出的物資認購會取消，已寄出的仍可收貨。企業名稱與聯絡資料會移除，匿名數量、捐款及積分紀錄會保留。",
            "This is permanent. Unshipped pledges will be cancelled. Shipped goods can still be received. Company names and contacts are removed. Anonymous quantities and accounting totals are retained.",
          )}
        </p>
        <label>
          {t("輸入目前密碼以確認", "Enter your password to confirm")}
          <input
            name="password"
            type="password"
            autoComplete="current-password"
            required
          />
        </label>
        {error === "1" && (
          <p role="alert">
            {t(
              "無法刪除，請確認密碼。共用示範帳號保留供試用。",
              "Check your password. Shared demo accounts are reserved.",
            )}
          </p>
        )}
        <button>{t("永久刪除帳號", "Permanently delete account")}</button>
      </form>
    </section>
  );
}

export const generateMetadata = pageTitle("隱私設定", "Privacy settings");
