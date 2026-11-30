import Link from "next/link";
import { requireUser } from "@/server/session";
import { language } from "@/server/language";
import { logout } from "../auth/actions";
export default async function Me() {
  const u = await requireUser(),
    t = await language();
  return (
    <section className="pm-panel">
      <h1>{u.name}</h1>
      <nav className="pm-links">
        {[
          ["preferences", "偏好分析", "Preferences"],
          ["favorites", "喜歡的毛孩", "Favorites"],
          ["applications", "領養進度", "Applications"],
          ["privacy", "資料與隱私", "Privacy"],
        ].map(([path, zh, en]) => (
          <Link key={path} href={"/me/" + path}>
            {t(zh, en)} →
          </Link>
        ))}
        {u.role === "ADMIN" && <Link href="/admin">平台管理</Link>}
        {u.role === "SHELTER_STAFF" && <Link href="/shelter">收容所管理</Link>}
      </nav>
      <form action={logout}>
        <button>{t("登出", "Sign out")}</button>
      </form>
    </section>
  );
}
