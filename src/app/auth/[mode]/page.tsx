import { BasicFields } from "@/components/BasicFields";
import { pageTitle } from "@/server/pageTitle";
import { returnPath } from "@/lib/returnPath";
import Link from "next/link";
import { notFound } from "next/navigation";
import { authenticate, register } from "../actions";
import { language } from "@/server/language";
export default async function Account({
  params,
  searchParams,
}: {
  params: Promise<{ mode: string }>;
  searchParams: Promise<{ reset?: string; error?: string; next?: string }>;
}) {
  const query = await searchParams;
  const next = returnPath(query.next);
  const suffix = next ? "?next=" + encodeURIComponent(next) : "";
  const mode = (await params).mode;
  if (!["register", "login"].includes(mode)) notFound();
  const create = mode === "register",
    t = await language();
  return (
    <section className="pm-panel narrow">
      <h1>
        {create
          ? t("建立帳號", "Create account")
          : t("登入浪抵家", "Sign in to 浪抵家")}
      </h1>
      <aside
        className="task-feedback"
        aria-label={t("示範站提醒", "Demo site notice")}
        style={{
          background: "var(--fog)",
          color: "var(--ink)",
          border: "1px solid var(--line)",
          borderLeft: "4px solid var(--leaf)",
          fontSize: "0.95rem",
          lineHeight: 1.65,
        }}
      >
        <p>
          <strong>
            {t(
              "浪抵家為動物領養示範站。",
              "浪抵家 is an animal adoption demo site.",
            )}
          </strong>{" "}
          {t(
            "請只使用本站專用密碼，切勿填寫信箱或其他服務的密碼。",
            "Use a password only for this site. Do not enter your email or other service passwords.",
          )}
        </p>
        <p>
          {create
            ? t(
                "註冊請填寫虛構姓名、聯絡資料與範例信箱（如 name@example.com）；本服務會儲存你輸入的示範資料。",
                "Register with a fictional name, contact details, and an example email (such as name@example.com). This service stores the demo data you enter.",
              )
            : t(
                "共用示範帳戶的資料對其他訪客可見，請勿填入真實個資。",
                "Data in shared demo accounts is visible to other visitors. Do not enter real personal information.",
              )}{" "}
          <Link
            href="/privacy"
            style={{ color: "var(--accent)", textUnderlineOffset: "3px" }}
          >
            <u>{t("隱私權政策", "Privacy policy")}</u>
          </Link>
        </p>
      </aside>
      {query.reset === "1" && (
        <p role="status">
          {t(
            "密碼已更新，請重新登入並產生新的備援碼。",
            "Password changed. Sign in and generate a new recovery code.",
          )}
        </p>
      )}
      {query.error && (
        <p role="alert">
          {!create ? (
            t(
              "登入失敗，請確認電子郵件和密碼後再試。",
              "Sign-in failed. Check your email and password and try again.",
            )
          ) : query.error === "limit" ? (
            t(
              "嘗試次數過多，請等一分鐘再註冊。",
              "Too many attempts. Wait one minute before trying again.",
            )
          ) : query.error === "length" ? (
            t(
              "密碼超過 72 位元組，請縮短後再試。",
              "Password exceeds 72 bytes. Please shorten it.",
            )
          ) : query.error === "household" ? (
            t(
              "同住人數須包含自己及勾選的幼兒、長者。",
              "Include yourself and each selected household member.",
            )
          ) : query.error === "details" ? (
            t(
              "請確認電子郵件、電話及必填資料，並勾選同意隱私權政策。",
              "Check your email, phone number and required fields, and accept the privacy policy.",
            )
          ) : (
            <>
              {t(
                "無法建立帳號。此電子郵件可能已註冊。若已有帳號，請",
                "We couldn’t create your account. If this email is already registered, ",
              )}
              <Link href={"/auth/login" + suffix}>
                <u>{t("直接登入", "sign in")}</u>
              </Link>
              {t(
                "。也可以改用其他電子郵件註冊。",
                ". You can also register with a different email address.",
              )}
            </>
          )}
        </p>
      )}
      <form action={create ? register : authenticate}>
        <input type="hidden" name="next" value={next} />
        {create && (
          <label>
            {t("姓名", "Name")}
            <input name="name" maxLength={50} required autoComplete="off" />
          </label>
        )}
        <label>
          {t("電子郵件", "Email")}
          <input
            type="email"
            name="email"
            autoComplete={create ? "off" : "email"}
            required
          />
        </label>
        <label>
          {create
            ? t(
                "密碼（至少 8 字元，最多 72 位元組）",
                "Password (8 characters minimum, 72 bytes maximum)",
              )
            : t("密碼", "Password")}
          <input
            name="password"
            type="password"
            autoComplete={create ? "new-password" : "current-password"}
            minLength={create ? 8 : 1}
            maxLength={create ? 72 : undefined}
            required
          />
        </label>
        {create && (
          <fieldset>
            <legend>{t("基本資料", "Basic details")}</legend>
            <p>
              {t(
                "資料會帶入申請表，送出前可以修改。示範網站請填虛構資料。",
                "These details prefill your applications. Use fictional data on this demo.",
              )}
            </p>
            <BasicFields
              en={t("", "en") === "en"}
              disableAutoComplete={create}
            />
          </fieldset>
        )}
        {create && (
          <label>
            <input type="checkbox" name="consent" required />{" "}
            {t("我已閱讀並同意", "I accept the")}{" "}
            <Link href="/privacy">{t("隱私權政策", "privacy policy")}</Link>{" "}
            {t("與", "and")}{" "}
            <Link href="/terms">{t("使用條款", "terms of use")}</Link>
          </label>
        )}
        {create && (
          <p
            style={{
              fontSize: "0.9rem",
              lineHeight: 1.55,
              color: "var(--quiet)",
            }}
          >
            {t(
              "新帳號預設關閉領養進度 Email；註冊後可至「我的帳戶」開啟並驗證信箱。",
              "Application progress emails are off by default for new accounts. You can enable and verify them in My account.",
            )}
          </p>
        )}
        <button>
          {create ? t("建立帳號", "Register") : t("登入", "Sign in")}
        </button>
      </form>
      {!create && (
        <p>
          <Link href="/auth/reset">{t("忘記密碼？", "Forgot password?")}</Link>
        </p>
      )}
      <Link href={(create ? "/auth/login" : "/auth/register") + suffix}>
        {create
          ? t("已有帳號？登入", "Already registered? Sign in")
          : t("第一次來？建立帳號", "New here? Create account")}
      </Link>
      {!create && process.env.RENDER === "true" && (
        <details>
          <summary>{t("試用示範帳號", "Try a demo account")}</summary>
          <p>
            {t(
              "共用領養人帳號，其他訪客也能查看資料。請只填虛構資料。",
              "Shared adopter account. Other visitors can see its data. Use fictional details only.",
            )}
          </p>
          <code>adopter@example.com</code>
          <br />
          <code>Passw0rd!demo</code>
          <p>
            {t(
              "收容所請使用專用密碼",
              "Shelter staff need a separate password",
            )}{" "}
            · staff@example.com
          </p>
        </details>
      )}
      {!create && process.env.RENDER !== "true" && (
        <details>
          <summary>{t("試用示範帳號", "Try a demo account")}</summary>
          <p>
            adopter@example.com
            <br />
            staff@example.com
            <br />
            admin@example.com
          </p>
          <code>Passw0rd!demo</code>
        </details>
      )}
    </section>
  );
}

export async function generateMetadata({
  params,
}: {
  params: Promise<{ mode: string }>;
}) {
  return (await params).mode === "login"
    ? pageTitle("登入", "Sign in")()
    : pageTitle("建立帳號", "Register")();
}
