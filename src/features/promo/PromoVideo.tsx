import Link from "next/link";
import { picks } from "./picks";
import { ShareFilm } from "./ShareFilm";
import "./promo.css";
export function PromoVideo({
  locale,
  home = false,
}: {
  locale: string;
  home?: boolean;
}) {
  const en = locale === "en",
    t = (z: string, e: string) => (en ? e : z),
    H = home ? "h2" : "h1",
    title = t("貓咪小劇場", "Little cat stories");
  return (
    <section className="promo-section">
      <div className="container">
        <H className="cinema-title">{title}</H>
        <p>
          {t(
            "原創 AI 輔助動畫・故事為虛構示範。每日精選在午夜更換，每週精選在週一更換，均以台灣時間為準。",
            "Original AI-assisted fictional shorts. Picks rotate at midnight in Taiwan, with a new weekly pick on Mondays.",
          )}
        </p>
        <div className="film-pair">
          {picks().map(({ id, zh, en: name, story, english }, i) => {
            const path = "/videos/stories/" + id,
              lines = (en ? english : story).split("|"),
              label = en ? name : zh;
            return (
              <article key={id}>
                <small>
                  {i ? t("每週一推", "This week") : t("每日一推", "Today")}
                </small>
                <h3>{label}</h3>
                <figure className="promo-screen">
                  <video
                    controls
                    playsInline
                    preload="none"
                    width="800"
                    height="450"
                    poster={path + ".webp"}
                    src={path + ".mp4"}
                    aria-label={label}
                  >
                    {[locale, en ? "zh-TW" : "en"].map((lang) => (
                      <track
                        key={lang}
                        kind="captions"
                        srcLang={lang}
                        label={lang === "en" ? "English" : "繁體中文"}
                        src={path + "." + lang + ".vtt"}
                        default={lang === locale}
                      />
                    ))}
                  </video>
                </figure>
                <details>
                  <summary>
                    {t("閱讀故事", "Read the story")} · 15 {t("秒", "sec")}
                  </summary>
                  {lines.map((line) => (
                    <p key={line}>{line}</p>
                  ))}
                </details>
              </article>
            );
          })}
        </div>
        <div className="promo-actions">
          {home ? (
            <Link className="secondary" href="/promo">
              {t("前往小劇場", "Visit the cinema")}
            </Link>
          ) : (
            <ShareFilm
              title={title}
              label={t("分享小劇場", "Share cinema")}
              copied={t("已複製", "Copied")}
              error={t("請複製網址", "Copy the page URL")}
            />
          )}
          <Link className="primary" href="/filter?species=CAT">
            {t("認識待領養的貓咪", "Meet adoptable cats")}
          </Link>
        </div>
      </div>
    </section>
  );
}
