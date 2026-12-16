import Image from "next/image";
import Link from "next/link";
import { picks, library } from "./picks";
import { ShareFilm } from "./ShareFilm";
import { CinemaVideo } from "./CinemaVideo";
import "./promo.css";

function CinemaStageCat() {
  return (
    <svg
      className="cinema-cat-svg"
      viewBox="0 0 220 132"
      fill="none"
      aria-hidden="true"
      focusable="false"
    >
      {/* Warm theater backdrop */}
      <rect
        x="4"
        y="8"
        width="212"
        height="116"
        rx="20"
        fill="#f6ecd4"
        stroke="#d9dccb"
        strokeWidth="2"
      />
      {/* Scalloped stage curtain valance */}
      <path
        d="M6 26c14 14 28 14 42 0 14 14 28 14 42 0 14 14 28 14 42 0 14 14 28 14 42 0 14 14 28 14 40 0V18a10 10 0 0 0-10-10H16A10 10 0 0 0 6 18z"
        fill="#ba4f27"
      />
      {/* Warm stage glow & stars */}
      <circle cx="174" cy="48" r="14" fill="#f2e5b3" />
      <circle cx="174" cy="48" r="6" fill="#fffdf6" />
      <path
        d="M42 48l2 5 5 2-5 2-2 5-2-5-5-2 5-2z"
        fill="#d49b2a"
      />
      <circle cx="62" cy="56" r="2.2" fill="#ba4f27" />
      <circle cx="150" cy="46" r="2.2" fill="#44684f" />

      {/* Mini film reel on left */}
      <g transform="translate(26 70)">
        <circle
          cx="18"
          cy="18"
          r="15"
          fill="#283e32"
          stroke="#44684f"
          strokeWidth="2"
        />
        <circle cx="18" cy="18" r="4" fill="#f2e5b3" />
        <circle cx="18" cy="9" r="2.5" fill="#fbf8ef" />
        <circle cx="27" cy="18" r="2.5" fill="#fbf8ef" />
        <circle cx="18" cy="27" r="2.5" fill="#fbf8ef" />
        <circle cx="9" cy="18" r="2.5" fill="#fbf8ef" />
      </g>

      {/* Velvet stage cushion */}
      <ellipse cx="122" cy="108" rx="56" ry="10" fill="#dce8d3" />

      {/* Original illustrated tabby cat watching the show */}
      <g>
        {/* Ears */}
        <path
          d="M98 63l3-17 14 10z"
          fill="#e28743"
          stroke="#283e32"
          strokeWidth="2.2"
          strokeLinejoin="round"
        />
        <path d="M101 60l2-9 7 5z" fill="#f4dbc4" />
        <path
          d="M142 63l-3-17-14 10z"
          fill="#e28743"
          stroke="#283e32"
          strokeWidth="2.2"
          strokeLinejoin="round"
        />
        <path d="M139 60l-2-9-7 5z" fill="#f4dbc4" />

        {/* Curled tail */}
        <path
          d="M150 101c13 0 21-7 18-16-2-6-9-7-14-3"
          stroke="#283e32"
          strokeWidth="10"
          strokeLinecap="round"
        />
        <path
          d="M150 101c13 0 21-7 18-16-2-6-9-7-14-3"
          stroke="#e28743"
          strokeWidth="6"
          strokeLinecap="round"
        />

        {/* Body */}
        <path
          d="M92 103c-2-20 8-35 28-36 20-1 33 12 33 32 0 7-4 11-12 11h-39c-6 0-9-2-10-7z"
          fill="#e28743"
          stroke="#283e32"
          strokeWidth="2.2"
          strokeLinejoin="round"
        />
        <ellipse cx="120" cy="92" rx="13" ry="13" fill="#fff6e8" />

        {/* Head */}
        <ellipse
          cx="120"
          cy="68"
          rx="23"
          ry="18"
          fill="#e28743"
          stroke="#283e32"
          strokeWidth="2.2"
        />
        {/* Forehead stripes */}
        <path
          d="M120 51v7M113 53l2 6M127 53l-2 6"
          stroke="#b85b25"
          strokeWidth="2.4"
          strokeLinecap="round"
        />
        {/* Muzzle */}
        <ellipse cx="120" cy="74" rx="11" ry="7" fill="#fff6e8" />
        {/* Happy curved eyes */}
        <path
          d="M108 67c2-3 5-3 7 0M125 67c2-3 5-3 7 0"
          stroke="#283e32"
          strokeWidth="2.2"
          strokeLinecap="round"
        />
        {/* Nose & smile */}
        <path d="M118 71.5h4l-2 2.4z" fill="#b43b10" />
        <path
          d="M116.5 75.5c1.5 1.8 2.8 1.8 3.5 0 .7 1.8 2 1.8 3.5 0"
          stroke="#283e32"
          strokeWidth="1.7"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
        {/* Whiskers */}
        <path
          d="M99 70l-8-1.5M99 74l-8 1.5M141 70l8-1.5M141 74l8 1.5"
          stroke="#283e32"
          strokeWidth="1.5"
          strokeLinecap="round"
        />
        {/* Front paws resting on stage */}
        <ellipse
          cx="109"
          cy="108"
          rx="8"
          ry="4.5"
          fill="#fff6e8"
          stroke="#283e32"
          strokeWidth="2"
        />
        <ellipse
          cx="131"
          cy="108"
          rx="8"
          ry="4.5"
          fill="#fff6e8"
          stroke="#283e32"
          strokeWidth="2"
        />
      </g>
    </svg>
  );
}

export function PromoVideo({
  locale,
  home = false,
  film,
}: {
  locale: string;
  home?: boolean;
  film?: string;
}) {
  const featured = picks();
  const selectedIndex = film ? library.findIndex((f) => f.id === film) : -1;
  const selected = selectedIndex >= 0 ? library[selectedIndex] : undefined;
  const prevFilm =
    selectedIndex >= 0
      ? library[(selectedIndex - 1 + library.length) % library.length]
      : undefined;
  const nextFilm =
    selectedIndex >= 0
      ? library[(selectedIndex + 1) % library.length]
      : undefined;
  const en = locale === "en",
    t = (z: string, e: string) => (en ? e : z),
    H = home ? "h2" : "h1",
    title = t("貓咪小劇場", "Little cat stories");

  return (
    <section className="promo-section">
      <div className="container">
        <div className="cinema-stage">
          <header className="cinema-header">
            <div className="cinema-header-copy">
              <span className="cinema-eyebrow">
                {t("暖心放映室 · 15 秒微動畫", "Warm Mini Cinema · 15s Shorts")}
              </span>
              <H id="cinema" className="cinema-title">
                {title}
              </H>
              <p className="cinema-subtitle">
                {t(
                  "原創 AI 輔助動畫・故事為虛構示範。每日精選在午夜更換，每週精選在週一更換，均以台灣時間為準。",
                  "Original AI-assisted fictional shorts. Picks rotate at midnight in Taiwan, with a new weekly pick on Mondays.",
                )}
              </p>
            </div>
            <div className="cinema-header-art">
              <CinemaStageCat />
            </div>
          </header>

          <div
            className="cinema-playbill"
            aria-label={t("今日與本週精選", "Today and this week's picks")}
          >
            {featured.map((pick, idx) => {
              const slotLabel = idx
                ? t("本週精選", "This week")
                : t("今日精選", "Today");
              const pickLabel = en ? pick.en : pick.zh;
              const href = selected
                ? `/promo?film=${pick.id}#cinema`
                : `#film-${pick.id}`;
              return (
                <Link
                  key={pick.id}
                  prefetch={false}
                  href={href}
                  className={
                    selected?.id === pick.id
                      ? "playbill-chip active"
                      : "playbill-chip"
                  }
                >
                  <Image
                    unoptimized
                    width={160}
                    height={90}
                    alt=""
                    src={`/videos/stories/${pick.id}.webp`}
                    className="playbill-still"
                  />
                  <span className="playbill-meta">
                    <span className="playbill-slot">{slotLabel}</span>
                    <strong className="playbill-name">{pickLabel}</strong>
                  </span>
                </Link>
              );
            })}
          </div>

          {selected && (
            <div className="cinema-nav-bar">
              <Link href="/promo" className="cinema-back">
                ← {t("回到每日與每週推薦", "Back to featured stories")}
              </Link>
              <span className="cinema-counter">
                {selectedIndex + 1} / {library.length}
              </span>
            </div>
          )}

          <div className={selected ? "film-pair single-film" : "film-pair"}>
            {(selected ? [selected] : featured).map(
              ({ id, zh, en: name, story, english }, i) => {
                const path = "/videos/stories/" + id,
                  lines = (en ? english : story).split("|"),
                  label = en ? name : zh;
                return (
                  <article key={id} id={"film-" + id} className="cinema-card">
                    <div className="cinema-card-head">
                      <small className="cinema-badge">
                        {selected
                          ? t("故事片庫", "Story library")
                          : i
                            ? t("每週一推", "This week")
                            : t("每日一推", "Today")}
                      </small>
                      <span className="cinema-duration">
                        15 {t("秒", "sec")}
                      </span>
                    </div>
                    <h3>{label}</h3>
                    <figure className="promo-screen">
                      <CinemaVideo
                        poster={path + ".webp"}
                        src={path + ".mp4"}
                        label={label}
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
                      </CinemaVideo>
                    </figure>
                    <details className="cinema-story">
                      <summary>
                        {t("閱讀故事", "Read the story")} · 15 {t("秒", "sec")}
                      </summary>
                      {lines.map((line) => (
                        <p key={line}>{line}</p>
                      ))}
                    </details>
                  </article>
                );
              },
            )}
          </div>

          {selected && prevFilm && nextFilm && (
            <nav
              className="cinema-pager"
              aria-label={t("切換短片", "Switch short film")}
            >
              <Link
                prefetch={false}
                href={"/promo?film=" + prevFilm.id + "#cinema"}
                className="cinema-pager-link"
              >
                <span className="cinema-pager-dir">
                  ← {t("上一部", "Previous")}
                </span>
                <strong>{en ? prevFilm.en : prevFilm.zh}</strong>
              </Link>
              <Link
                prefetch={false}
                href={"/promo?film=" + nextFilm.id + "#cinema"}
                className="cinema-pager-link cinema-pager-next"
              >
                <span className="cinema-pager-dir">
                  {t("下一部", "Next")} →
                </span>
                <strong>{en ? nextFilm.en : nextFilm.zh}</strong>
              </Link>
            </nav>
          )}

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

        {!home && (
          <section id="library" className="cinema-library-section">
            <div className="cinema-library-head">
              <h2>
                {t("故事片庫", "Story library")} · {library.length}
              </h2>
              <p>
                {t(
                  "點選任一劇照即可進入單片放映模式。",
                  "Select any still to open single-film screening mode.",
                )}
              </p>
            </div>
            <div className="film-library">
              {library.map((f, idx) => (
                <Link
                  prefetch={false}
                  key={f.id}
                  href={"/promo?film=" + f.id + "#cinema"}
                  aria-current={selected?.id === f.id ? "page" : undefined}
                >
                  <span className="film-thumb">
                    <Image
                      unoptimized
                      width={800}
                      height={450}
                      alt=""
                      src={"/videos/stories/" + f.id + ".webp"}
                    />
                    <span className="film-index" aria-hidden="true">
                      {String(idx + 1).padStart(2, "0")}
                    </span>
                  </span>
                  <span className="film-thumb-title">{en ? f.en : f.zh}</span>
                </Link>
              ))}
            </div>
          </section>
        )}
      </div>
    </section>
  );
}
