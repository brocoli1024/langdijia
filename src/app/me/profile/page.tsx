import { requireUser } from "@/server/session";
import { language } from "@/server/language";
import { basicFor } from "@/server/member-basic";
import { BasicFields } from "@/components/BasicFields";
import { updateProfile } from "../../auth/recovery";
import { Backup } from "./Backup";
export default async function Profile({
  searchParams,
}: {
  searchParams: Promise<{ saved?: string; error?: string }>;
}) {
  const u = await requireUser(),
    t = await language(),
    en = t("", "en") === "en",
    q = await searchParams;
  return (
    <section className="pm-panel narrow">
      <h1>{t("基本資料與帳號復原", "Profile and recovery")}</h1>
      <p>{u.email}</p>
      {u.isDemo ? (
        <p>
          {t(
            "共用示範帳號無法修改資料或產生備援碼。",
            "Shared demo profiles cannot be edited or recovered.",
          )}
        </p>
      ) : (
        <>
          <p>
            {t(
              "變更會帶入新申請。既有草稿或已送出的申請維持原資料。示範站請使用虛構資料。",
              "Changes apply to new applications. Existing drafts and submissions are unchanged. Use fictional details here.",
            )}
          </p>
          {q.saved && (
            <p role="status">{t("已儲存基本資料。", "Profile saved.")}</p>
          )}
          {q.error && (
            <p role="alert">
              {t(
                "請確認姓名、電話與家庭人數。",
                "Check your name, phone and household size.",
              )}
            </p>
          )}
          <form action={updateProfile}>
            <label>
              {t("姓名", "Name")}
              <input
                required
                name="name"
                maxLength={50}
                defaultValue={u.name}
              />
            </label>
            <BasicFields en={en} initial={await basicFor(u.id)} />
            <button>{t("儲存基本資料", "Save profile")}</button>
          </form>
          <Backup en={en} />
        </>
      )}
    </section>
  );
}
