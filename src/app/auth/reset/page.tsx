import Link from "next/link";
import { language } from "@/server/language";
import { requestCode, resetPassword } from "../recovery";
export default async function Reset({
  searchParams,
}: {
  searchParams: Promise<{ state?: string }>;
}) {
  const t = await language(),
    { state } = await searchParams,
    mail = !!(process.env.RESEND_API_KEY && process.env.RESET_FROM);
  const email = (
    <label>
      {t("帳號電子郵件", "Account email")}
      <input type="email" name="email" required autoComplete="email" />
    </label>
  );
  return (
    <section className="pm-panel narrow">
      <h1>{t("重設密碼", "Reset password")}</h1>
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
          {mail
            ? t(
                "重設密碼僅適用本站復原碼或本站寄發的驗證碼，請勿輸入其他服務的驗證碼。",
                "Password reset only accepts this site’s recovery code or a code sent by this site. Do not enter codes from other services.",
              )
            : t(
                "重設密碼僅適用本站復原碼，請勿輸入其他服務的驗證碼。",
                "Password reset only accepts this site’s recovery code. Do not enter codes from other services.",
              )}{" "}
          <Link
            href="/privacy"
            style={{ color: "var(--accent)", textUnderlineOffset: "3px" }}
          >
            <u>{t("隱私權政策", "Privacy policy")}</u>
          </Link>
        </p>
      </aside>
      {state === "requested" && (
        <p role="status">
          {t(
            "若帳號符合條件，請查看信箱及垃圾郵件。驗證碼有效 15 分鐘。",
            "For eligible accounts, check your inbox and spam. Codes expire in 15 minutes.",
          )}
        </p>
      )}
      {state === "invalid" && (
        <p role="alert">
          {t(
            "帳號或驗證碼無效、已使用或已過期。若多次嘗試，請稍後再試。",
            "Invalid account, used or expired code. After repeated attempts, try later.",
          )}
        </p>
      )}
      {state === "password" && (
        <p role="alert">
          {t(
            "兩次密碼須一致，至少 8 個字元，最多 72 位元組。",
            "Passwords must match, with at least 8 characters and at most 72 bytes.",
          )}
        </p>
      )}
      {mail ? (
        <form action={requestCode}>
          {email}
          <button>{t("寄送一次性驗證碼", "Email a one-time code")}</button>
        </form>
      ) : (
        <p>
          {t(
            "示範站尚未啟用寄信。請使用先前在「我的 → 基本資料與帳號復原」保存的備援碼。若仍在其他裝置登入且知道目前密碼，可在該處產生。沒有備援碼時無法自行重設。",
            "Email delivery is off. Use the code saved under Profile and recovery. Without a previously saved code you cannot reset here.",
          )}
        </p>
      )}
      <form action={resetPassword}>
        {email}
        <label>
          {t("一次性驗證碼或備援碼", "One-time or recovery code")}
          <input
            name="code"
            required
            autoComplete="one-time-code"
            maxLength={36}
          />
        </label>
        {["password", "confirm"].map((name, i) => (
          <label key={name}>
            {i
              ? t("再次輸入新密碼", "Repeat password")
              : t(
                  "新密碼（至少 8 字元，最多 72 位元組）",
                  "New password (8 characters minimum, 72 bytes maximum)",
                )}
            <input
              type="password"
              name={name}
              required
              minLength={8}
              maxLength={72}
              autoComplete="new-password"
            />
          </label>
        ))}
        <button>
          {t("重設密碼並登出所有裝置", "Reset and sign out all devices")}
        </button>
      </form>
      <Link href="/auth/login">{t("返回登入", "Back to sign in")}</Link>
    </section>
  );
}
