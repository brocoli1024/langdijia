import Link from "next/link";
import { db } from "@/server/db";
import { language } from "@/server/language";
import { pageTitle } from "@/server/pageTitle";
import { requireUser } from "@/server/session";
import { formatTaipeiDate } from "@/server/adoption/followup-email";
import { getEmailPreferenceState } from "@/server/adoption/email-preference";
import { NotificationSettings } from "./NotificationSettings";
import styles from "./notifications.module.css";

export default async function NotificationsSettingsPage() {
  const user = await requireUser();
  const t = await language();
  const en = t("zh", "en") === "en";
  const state = await getEmailPreferenceState(db, user);

  return (
    <section className={`pm-panel ${styles.page}`}>
      <Link href="/me" className={styles.backLink}>
        <span aria-hidden="true">←</span>
        <span>{t("返回我的帳戶", "Back to my account")}</span>
      </Link>

      <header className={styles.header}>
        <span className={styles.eyebrow}>
          {t("帳戶設定", "Account settings")}
        </span>
        <h1 className={styles.title}>
          {t("領養進度 Email 通知", "Application email alerts")}
        </h1>
        <p className={styles.subtitle}>
          {t(
            "管理五項領養審核狀態（開始審核、需要補件、家訪階段、核准、未通過）的純文字 Email 通知。站內通知與領養後近況回報提醒維持獨立運作。",
            "Manage plain-text email alerts for the five application review updates (in review, details needed, home visit, approved, not approved). In-app notices and post-adoption check-in reminders stay unaffected.",
          )}
        </p>
      </header>

      <NotificationSettings
        en={en}
        isDemo={user.isDemo}
        enabled={state.enabled}
        verified={state.verified}
        emailChanged={state.emailChanged}
        verifiedDateText={
          state.verifiedAt ? formatTaipeiDate(state.verifiedAt) : null
        }
        eligible={state.eligible}
        ineligibleReason={state.ineligibleReason}
        emailMasked={state.emailMasked}
        mailConfigured={state.mailConfigured}
        activeChallenge={Boolean(state.activeChallengeExpiresAt)}
      />
    </section>
  );
}

export const generateMetadata = pageTitle(
  "領養進度 Email 通知",
  "Application email alerts",
);
