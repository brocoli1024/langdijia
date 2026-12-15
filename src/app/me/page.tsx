import { accountName } from "@/lib/display";
import { checkinPath, noticeBody, noticeTitle } from "@/lib/notice-display";
import { pageTitle } from "@/server/pageTitle";
import { db } from "@/server/db";
import Link from "next/link";
import { requireUser } from "@/server/session";
import { language } from "@/server/language";
import { logout } from "../auth/actions";
export default async function Me() {
  const u = await requireUser(),
    t = await language();
  const en = t("zh", "en") === "en";
  const needsBackup =
    !u.isDemo &&
    !(await db.recoveryCode.count({ where: { userId: u.id, kind: "backup" } }));
  const notices = await db.notification.findMany({
    where: { userId: u.id },
    orderBy: { createdAt: "desc" },
    take: 8,
    select: { id: true, title: true, message: true, createdAt: true },
  });
  const applicationHref =
    u.role === "SHELTER_STAFF" && u.shelterId
      ? "/shelter/applications"
      : "/me/applications";
  return (
    <section className="pm-panel">
      <h1>{accountName(u.id, u.name, en)}</h1>
      {needsBackup && (
        <p>
          <Link href="/me/profile#recovery">
            <u>{t("先保存一次性備援碼", "Save a one-time recovery code")}</u>
          </Link>
          {t("，忘記密碼時可用。", " in case you forget your password.")}
        </p>
      )}
      <nav className="pm-links">
        {[
          ["profile", "基本資料與帳號復原", "Profile and recovery"],
          ["preferences", "偏好分析", "Preferences"],
          ["favorites", "喜歡的毛孩", "Favorites"],
          ["sponsorships", "我的物資認購", "My supply pledges"],
          ["applications", "領養進度", "Applications"],
          ["followups", "領養後近況", "Post-adoption check-ins"],
          ["privacy", "資料與隱私", "Privacy"],
        ].map(([path, zh, en]) => (
          <Link key={path} href={"/me/" + path}>
            {t(zh, en)} →
          </Link>
        ))}
        {u.role === "ADMIN" && (
          <Link href="/admin">{t("平台管理", "Platform administration")}</Link>
        )}
        {u.role === "SHELTER_STAFF" && (
          <Link href="/shelter">{t("收容所管理", "Shelter dashboard")}</Link>
        )}
      </nav>
      {notices.length > 0 && (
        <section>
          <h2>{t("近期通知", "Recent notifications")}</h2>
          <ul>
            {notices.map((n) => {
              const embeddedPath =
                checkinPath(n.message) ??
                n.message.match(
                  /(?:^|\s)(\/me\/adopted\/[\w-]+(?:\/photos\?month=(?:1|2|3|6|9|12))?)(?=\s|$)/,
                )?.[1];
              const isApplicationNotice =
                /^(?:領養申請|領養進度)|Adoption application|Application update/.test(
                  n.title,
                ) ||
                /^.+ · (?:SUBMITTED|IN_REVIEW|NEED_INFO|HOME_VISIT|APPROVED|REJECTED|WITHDRAWN)$/.test(
                  n.message,
                );
              const href =
                embeddedPath ??
                (isApplicationNotice ? applicationHref : undefined);
              return (
                <li key={n.id}>
                  <strong>{noticeTitle(n.title, en)}</strong>
                  <p>
                    {noticeBody(
                      embeddedPath
                        ? n.message.replace(embeddedPath, "").trim()
                        : n.message,
                      en,
                    )}
                  </p>
                  {href && (
                    <Link href={href}>
                      {href.startsWith("/me/followups#")
                        ? t("查看本期回報", "Open this check-in")
                        : href.includes("/photos?")
                          ? t("前往成長相簿", "Open photo album")
                          : href === "/shelter/applications"
                            ? t("前往領養申請審核", "Review applications")
                            : href === "/me/applications"
                              ? t("查看領養進度", "View applications")
                              : t("查看領養旅程", "View journey")}
                    </Link>
                  )}
                  <small>
                    {n.createdAt.toLocaleDateString(t("zh-TW", "en"), {
                      timeZone: "Asia/Taipei",
                    })}
                  </small>
                </li>
              );
            })}
          </ul>
        </section>
      )}
      <form action={logout}>
        <button>{t("登出", "Sign out")}</button>
      </form>
    </section>
  );
}

export const generateMetadata = pageTitle("我的帳戶", "My account");
