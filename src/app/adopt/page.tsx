import Link from "next/link";
import { language } from "@/server/language";
import "../rehome/flow.css";
export default async function Adopt() {
  const t = await language();
  return (
    <section className="placement">
      <h1>{t("我要領養", "Adopt a pet")}</h1>
      <p>
        {t(
          "先認識毛孩，從牠的介紹頁提出申請。送出問答後，由送養人或收容所安排面談與交接。",
          "Meet pets and apply from a pet profile. A person reviews your answers and arranges a meeting and handoff.",
        )}
      </p>
      <nav>
        {[
          ["/filter", t("條件篩選", "Filter pets")],
          ["/discover", t("認識待領養毛孩", "Meet available pets")],
          ["/match", t("智慧配對", "Lifestyle match")],
          ["/adoption-preferences", t("我的領養偏好", "Adoption preferences")],
          ["/me/favorites", t("我的收藏", "Favorites")],
          [
            "/me/applications",
            t("申請進度與問答補件", "Applications and follow-up questions"),
          ],
        ].map(([href, label]) => (
          <Link key={href} href={href}>
            {label} →
          </Link>
        ))}
      </nav>
    </section>
  );
}
