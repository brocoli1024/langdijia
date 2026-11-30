import Link from "next/link";
import zh from "../../../messages/promo.zh-TW.json";
import en from "../../../messages/promo.en.json";
import { CatChefAnimation } from "./CatChefAnimation";
import { ShareFilm } from "./ShareFilm";
import type { PromoMedia } from "./media";
import "./promo.css";
export function PromoVideo({
  media,
  locale,
  home = false,
}: {
  media: PromoMedia;
  locale: string;
  home?: boolean;
}) {
  const m = locale === "en" ? en : zh;
  const Heading = home ? "h2" : "h1";
  return (
    <section className="promo-section">
      <div className="container promo-inner">
        <div className="promo-copy">
          <Heading>{m.title}</Heading>
          <p>{m.description}</p>
          <div className="promo-actions">
            <Link prefetch={false} href="/discover" className="primary">
              {m.cta}
            </Link>
            {home ? (
              <Link prefetch={false} className="secondary" href="/promo">
                {m.more}
              </Link>
            ) : (
              <ShareFilm
                label={m.share}
                copied={m.copied}
                error={m.shareError}
                title={m.title}
              />
            )}
          </div>
        </div>
        <figure className="promo-screen">
          {media ? (
            <video
              controls
              muted
              autoPlay
              loop
              playsInline
              preload="metadata"
              poster={media.poster}
              aria-label={m.video}
            >
              {media.webm && <source src={media.webm} type="video/webm" />}
              {media.src && <source src={media.src} type="video/mp4" />}
              {media.captions && (
                <track
                  kind="captions"
                  srcLang="zh-TW"
                  label={m.cap}
                  src={media.captions}
                  default
                />
              )}
            </video>
          ) : (
            <CatChefAnimation m={m} />
          )}
          <figcaption>
            {(!media || media.aiGenerated) && <strong>{m.ai}</strong>}{" "}
            {media ? m.video : m.animation}
          </figcaption>
        </figure>
      </div>
    </section>
  );
}
