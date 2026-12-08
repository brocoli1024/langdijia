import Link from "next/link";
import Image from "next/image";
import { language } from "@/server/language";
import "./hub.css";
export default async function Adopt() {
  const t = await language();
  const ways = [
    [
      "/discover",
      t("滑卡認識毛孩", "Browse by swiping"),
      t(
        "還沒有想法？一次認識一隻，喜歡就收藏。",
        "Meet one pet at a time and save your favourites.",
      ),
      "7210260",
    ],
    [
      "/filter",
      t("條件篩選", "Filter pets"),
      t(
        "已有明確條件？直接按地區、種類或年齡找。",
        "Search by location, species or age.",
      ),
      "1805164",
    ],
    [
      "/match",
      t("智慧配對", "Lifestyle match"),
      t(
        "想知道誰適合你？回答生活問卷，看看推薦原因。",
        "Answer questions about your routine and see why each pet might suit you.",
      ),
      "1170986",
    ],
  ];
  return (
    <section className="adoption-hub container">
      <h1>{t("我要領養", "Adopt a pet")}</h1>
      <p>
        {t(
          "從毛孩介紹頁提出申請，再由送養人或收容所安排問答、面談與交接。",
          "Apply from a pet profile. The owner or shelter arranges questions, an interview and the handoff.",
        )}
      </p>
      <nav aria-label={t("找毛孩", "Find a pet")} className="adopt-ways">
        {ways.map(([href, title, desc, id]) => (
          <Link key={href} href={href}>
            <Image
              src={"/art/" + id + ".jpg"}
              alt=""
              width={640}
              height={400}
              unoptimized
            />
            <strong>{title} →</strong>
            <span>{desc}</span>
          </Link>
        ))}
      </nav>
      <small>
        {t(
          "情境示意照來自 Pexels。個案資訊請以毛孩介紹頁為準。",
          "Illustrative photos from Pexels. See individual profiles for adoption details.",
        )}
      </small>
      <h2>{t("我的領養進度", "My adoption journey")}</h2>
      <nav className="adopt-tools">
        {[
          [
            "/adoption-preferences",
            t("我的領養偏好", "Adoption preferences"),
            t(
              "設定下次找毛孩時沿用的偏好",
              "Save preferences for future searches",
            ),
          ],
          [
            "/me/favorites",
            t("我的收藏", "Favourites"),
            t("再看看喜歡的毛孩", "Revisit saved pets"),
          ],
          [
            "/me/applications",
            t("申請進度與問答補件", "Applications and follow-up questions"),
            t(
              "繼續草稿、回覆問題或追蹤審核",
              "Resume drafts, reply to questions or track decisions",
            ),
          ],
        ].map(([href, title, desc]) => (
          <Link key={href} href={href}>
            <strong>{title}</strong>
            <span>{desc} →</span>
          </Link>
        ))}
      </nav>
    </section>
  );
}
