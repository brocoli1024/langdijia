"use client";

import { useActionState } from "react";
import {
  updateNotificationSettingsAction,
  type NotificationActionState,
} from "./actions";
import styles from "./notifications.module.css";

const INITIAL_STATE: NotificationActionState = { kind: "idle", code: "" };
const DELIVERY_SENDER_EMAIL = "langdijia.notify@gmail.com";

export interface NotificationSettingsProps {
  en: boolean;
  isDemo: boolean;
  enabled: boolean;
  verified: boolean;
  emailChanged: boolean;
  verifiedDateText: string | null;
  eligible: boolean;
  ineligibleReason: string | null;
  emailMasked: string;
  mailConfigured: boolean;
  activeChallenge: boolean;
}

function errorMessage(state: NotificationActionState, en: boolean): string {
  switch (state.code) {
    case "demo_user":
      return en
        ? "Shared demo accounts cannot change email notification settings."
        : "共用示範帳號無法變更 Email 通知設定。";
    case "suspended_user":
      return en
        ? "This account is currently suspended."
        : "此帳號目前已停權，無法變更設定。";
    case "excluded_domain":
      return en
        ? "Example or placeholder email domains cannot receive real verification codes."
        : "示範或保留網域信箱無法接收真實認證信。";
    case "invalid_recipient":
      return en
        ? "Your account email address is not valid for email delivery."
        : "目前帳號的 Email 格式無法寄送通知。";
    case "email_unconfigured":
      return en
        ? "Real email delivery is not configured in this environment."
        : "此環境尚未啟用真實寄信服務，無法寄送驗證碼。";
    case "cooldown":
      return en
        ? `Please wait ${state.retryAfterSeconds ?? 60} seconds before requesting another code.`
        : `請於 ${state.retryAfterSeconds ?? 60} 秒後再重新寄送驗證碼。`;
    case "rate_limited":
      return en
        ? "Hourly verification code limit reached. Please try again later."
        : "已達每小時驗證碼寄送上限，請稍後再試。";
    case "delivery_failed":
      return en
        ? "Could not deliver the verification code right now. Please try again later."
        : "目前無法寄出驗證碼，請稍後再試。";
    case "invalid_format":
      return en
        ? "Please enter the 6-digit numeric code."
        : "請輸入 6 位數字驗證碼。";
    case "expired_or_missing":
      return en
        ? "No active verification code found, or the code has expired. Please request a new one."
        : "目前沒有有效驗證碼，或驗證碼已過期，請重新取得。";
    case "invalid_code":
      return en
        ? `Incorrect code. Remaining attempts: ${state.remainingAttempts ?? 0}.`
        : `驗證碼不正確，尚餘 ${state.remainingAttempts ?? 0} 次嘗試機會。`;
    case "too_many_attempts":
      return en
        ? "Too many incorrect attempts. Please request a new verification code."
        : "錯誤次數過多，驗證碼已失效，請重新寄送。";
    default:
      return en
        ? "Action could not be completed. Please try again."
        : "操作未完成，請稍後再試。";
  }
}

export function NotificationSettings(props: NotificationSettingsProps) {
  const {
    en,
    isDemo,
    enabled,
    verified,
    emailChanged,
    verifiedDateText,
    eligible,
    ineligibleReason,
    emailMasked,
    mailConfigured,
    activeChallenge,
  } = props;
  const t = (zh: string, enText: string) => (en ? enText : zh);

  // Single action state guarantees the latest action replaces any prior message without conflicting leftovers.
  const [actionState, formAction, pending] = useActionState(
    updateNotificationSettingsAction,
    INITIAL_STATE,
  );

  const showVerified = enabled && verified;
  const showDefaultUnverified = enabled && !verified;
  const showDeliveryHint = !isDemo && eligible && mailConfigured;
  const feedback = actionState.kind !== "idle" ? actionState : null;

  return (
    <div className={styles.stack}>
      <div className={styles.statusCard}>
        <div className={styles.statusHeader}>
          <h2 className={styles.cardTitle}>
            {t("目前狀態", "Current status")}
          </h2>
          <span
            className={`${styles.badge} ${
              showVerified
                ? styles.badgeVerified
                : showDefaultUnverified
                  ? styles.badgeUnverified
                  : styles.badgeOff
            }`}
          >
            {showVerified
              ? t("已啟用並已驗證", "Enabled & verified")
              : showDefaultUnverified
                ? t("預設啟用（未驗證）", "Enabled by default (unverified)")
                : emailChanged
                  ? t("已暫停（需重新驗證）", "Paused (re-verify required)")
                  : t("已關閉", "Off")}
          </span>
        </div>

        <p className={styles.bodyText}>
          {t("綁定帳號信箱：", "Account email: ")}
          <span className={styles.maskedEmail}>{emailMasked}</span>
        </p>

        {showVerified && verifiedDateText && (
          <p className={styles.metaText}>
            {t(
              `驗證日期：${verifiedDateText}（台北時間）。通知僅會寄給此帳號信箱。`,
              `Verified on ${verifiedDateText} (Taipei time). Alerts go only to this account address.`,
            )}
          </p>
        )}

        {showDefaultUnverified && (
          <p className={styles.metaText}>
            {t(
              "既有帳號未手動設定前會維持接收領養進度 Email 通知，目前標記為尚未驗證。您可以隨時關閉，或透過一次性驗證碼完成驗證。",
              "Existing accounts without a saved preference remain subscribed to application progress emails and are marked unverified. You can turn them off anytime or verify with a one-time code.",
            )}
          </p>
        )}

        {!enabled && (
          <p className={styles.metaText}>
            {emailChanged
              ? t(
                  "您的帳號信箱已變更，領養進度 Email 通知目前已暫停，排隊中的進度信不會寄出。請透過一次性驗證碼重新驗證目前信箱後再啟用。站內通知仍會正常顯示。",
                  "Your account email changed, so application progress emails are paused and queued messages will not be sent. Verify this email address with a one-time code to turn them back on. In-app notifications continue normally.",
                )
              : t(
                  "領養進度 Email 目前為關閉狀態，排隊中的進度信不會寄出。站內通知仍會正常顯示。如需啟用，請透過一次性驗證碼確認。",
                  "Application progress emails are currently off and queued messages will not be sent. In-app notifications continue normally. Verify with a one-time code to enable them.",
                )}
          </p>
        )}

        {showDeliveryHint && (
          <p className={`${styles.bodyText} ${styles.metaText}`}>
            {showVerified
              ? t(
                  `若沒收到進度通知，請檢查垃圾郵件並核對寄件地址 ${DELIVERY_SENDER_EMAIL}，也可隨時在站內查看領養進度。`,
                  `If you miss a progress alert, check your spam folder and look for ${DELIVERY_SENDER_EMAIL}. You can also check application updates anytime in the app.`,
                )
              : showDefaultUnverified
                ? t(
                    `若未收到驗證碼或進度通知，請檢查垃圾郵件並核對寄件地址 ${DELIVERY_SENDER_EMAIL}，也可隨時在站內查看領養進度。`,
                    `If you do not receive a verification code or progress alerts, check your spam folder and look for ${DELIVERY_SENDER_EMAIL}. You can also check application updates anytime in the app.`,
                  )
                : t(
                    `若未收到驗證碼，請檢查垃圾郵件並核對寄件地址 ${DELIVERY_SENDER_EMAIL}。`,
                    `If you do not receive a verification code, check your spam folder and look for ${DELIVERY_SENDER_EMAIL}.`,
                  )}
          </p>
        )}
      </div>

      {feedback && (
        <p
          role={feedback.kind === "error" ? "alert" : "status"}
          aria-live="polite"
          className={
            feedback.kind === "error" ? styles.alertBox : styles.statusBox
          }
        >
          {feedback.kind === "ok"
            ? feedback.code === "disabled"
              ? t(
                  `已關閉領養進度 Email 通知，並取消 ${feedback.cancelledCount ?? 0} 封排隊中的信件。`,
                  `Application email alerts turned off. Cancelled ${feedback.cancelledCount ?? 0} queued message(s).`,
                )
              : feedback.code === "code_sent"
                ? t(
                    "已寄出 6 位數一次性驗證碼至您登入帳號的信箱，10 分鐘內有效。",
                    "A 6-digit one-time code was sent to your account email. It expires in 10 minutes.",
                  )
                : t(
                    "驗證成功，已啟用並綁定領養進度 Email 通知。",
                    "Verified. Application progress email alerts are now enabled for this account email.",
                  )
            : errorMessage(feedback, en)}
        </p>
      )}

      {isDemo ? (
        <div className={styles.noticeCard} role="note">
          <p className={styles.bodyText}>
            {t(
              "共用示範帳號不支援關閉或驗證寄信設定，也不會寄出真實郵件。",
              "Shared demo accounts cannot modify email alert settings or send real verification emails.",
            )}
          </p>
        </div>
      ) : (
        <div className={styles.actionsGrid}>
          {enabled && (
            <section className={styles.actionCard} aria-labelledby="opt-out-heading">
              <h2 id="opt-out-heading" className={styles.cardTitle}>
                {t("關閉 Email 通知", "Turn off email alerts")}
              </h2>
              <p className={styles.metaText}>
                {t(
                  "關閉後會立即取消尚在排隊中的領養進度 Email，僅保留站內通知。",
                  "Turning off immediately cancels any queued application progress emails. In-app notifications remain active.",
                )}
              </p>
              <form action={formAction} className={styles.inlineForm}>
                <input type="hidden" name="intent" value="disable" />
                <button
                  type="submit"
                  className={styles.secondaryBtn}
                  disabled={pending}
                >
                  {pending
                    ? t("處理中…", "Updating…")
                    : t("關閉領養進度 Email", "Turn off email alerts")}
                </button>
              </form>
            </section>
          )}

          {(!enabled || !verified) && (
            <section className={styles.actionCard} aria-labelledby="verify-heading">
              <h2 id="verify-heading" className={styles.cardTitle}>
                {enabled
                  ? t("驗證目前信箱", "Verify your current email")
                  : emailChanged
                    ? t("重新驗證信箱並啟用", "Re-verify email to enable")
                    : t("以一次性驗證碼啟用", "Enable with a one-time code")}
              </h2>
              <p className={styles.metaText}>
                {t(
                  "系統只會將 6 位數驗證碼寄給目前登入帳號的地址（無法指定其他收件人）。每 60 秒限寄一次，每小時最多 3 次，驗證碼 10 分鐘內有效且最多輸入 5 次。",
                  "Codes are sent only to your signed-in account email (custom recipients are not allowed). Limit: 1 send per 60 seconds, 3 per hour, 10-minute expiry, 5 attempts.",
                )}
              </p>

              {!eligible && (
                <p className={styles.alertBox} role="note">
                  {ineligibleReason === "excluded_domain"
                    ? t(
                        "目前信箱屬於保留示範網域，無法接收真實驗證信。",
                        "Your account uses a reserved example domain and cannot receive real verification codes.",
                      )
                    : t(
                        "目前帳號信箱資格不符合寄信條件。",
                        "This account email is not eligible for email delivery.",
                      )}
                </p>
              )}

              {eligible && !mailConfigured && (
                <p className={styles.noticeCard} role="note">
                  <span className={styles.bodyText}>
                    {t(
                      "此環境尚未設定真實寄信服務（GAS），目前無法寄出驗證碼。",
                      "Real email delivery (GAS) is not configured in this environment, so codes cannot be sent yet.",
                    )}
                  </span>
                </p>
              )}

              <div className={styles.verifyControls}>
                <form action={formAction} className={styles.inlineForm}>
                  <input type="hidden" name="intent" value="send_code" />
                  <button
                    type="submit"
                    className={styles.primaryBtn}
                    disabled={pending || !eligible || !mailConfigured}
                  >
                    {pending
                      ? t("處理中…", "Updating…")
                      : t("寄送一次性驗證碼", "Send one-time code")}
                  </button>
                </form>

                <form action={formAction} className={styles.codeForm}>
                  <input type="hidden" name="intent" value="verify_code" />
                  <label htmlFor="email-otp-code" className={styles.codeLabel}>
                    {t("輸入 6 位數驗證碼", "Enter 6-digit code")}
                  </label>
                  <div className={styles.codeRow}>
                    <input
                      id="email-otp-code"
                      name="code"
                      type="text"
                      inputMode="numeric"
                      autoComplete="one-time-code"
                      pattern="\d{6}"
                      maxLength={6}
                      required
                      placeholder="123456"
                      className={styles.codeInput}
                      disabled={!eligible}
                      aria-describedby="email-otp-hint"
                    />
                    <button
                      type="submit"
                      className={styles.primaryBtn}
                      disabled={pending || !eligible}
                    >
                      {pending
                        ? t("處理中…", "Updating…")
                        : enabled
                          ? t("完成驗證", "Verify email")
                          : t("驗證並啟用", "Verify & enable")}
                    </button>
                  </div>
                  <p id="email-otp-hint" className={styles.hintText}>
                    {activeChallenge
                      ? showDeliveryHint
                        ? t(
                            "已有尚未過期的驗證碼，請輸入 6 位數字完成驗證。",
                            "An active code is waiting. Enter the 6-digit code to finish verifying.",
                          )
                        : t(
                            "已有尚未過期的驗證碼，請查看收件匣或垃圾信件匣。",
                            "An active code is waiting. Please check your inbox or spam folder.",
                          )
                      : t(
                          "驗證碼僅保存安全雜湊，並與此帳號及目前地址綁定。",
                          "Only a salted hash is stored, bound to this account and current email.",
                        )}
                  </p>
                </form>
              </div>
            </section>
          )}
        </div>
      )}
    </div>
  );
}
