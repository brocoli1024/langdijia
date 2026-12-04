import { pageTitle } from "@/server/pageTitle";
import Link from "next/link";
import { HomeExtras } from "../features/promo/HomeExtras";
import Image from "next/image";
import { siteLanguage } from "../components/site-messages";
import { SiteIcon, type SiteIconName } from "../components/SiteIcon";

const features: [string, SiteIconName][] = [
  ["/discover", "paw"],
  ["/match", "match"],
  ["/guides", "guide"],
  ["/donate", "donation"],
  ["/play", "play"],
  ["/promo", "film"],
];

export default async function Home() {
  const { m, locale } = await siteLanguage();
  return (
    <div className="home">
      <section className="hero container">
        <div className="hero-copy">
          <span className="mast" aria-hidden="true">
            01　 /　 ADOPTION JOURNAL
          </span>
          <h1>
            {m.hero1}
            <br />
            <em>{m.hero2}</em>
          </h1>
          <p>{m.intro}</p>
          <div className="hero-actions">
            <Link prefetch={false} className="primary" href="/discover">
              <SiteIcon name="paw" size={19} />
              {m.primary}
            </Link>
            <Link prefetch={false} className="secondary" href="/match">
              {m.secondary}
              <SiteIcon name="arrow" size={17} />
            </Link>
          </div>
        </div>
        <figure className="hero-figure">
          <Image
            src="/art/hello.svg"
            alt={
              locale === "en"
                ? "A smiling dog and calico cat in the afternoon sun"
                : "午後陽光下，米克斯和三花貓靠在一起微笑"
            }
            width={800}
            height={730}
            priority
            unoptimized
          />
          <svg className="seal" viewBox="0 0 120 120" aria-hidden="true">
            <circle cx="60" cy="60" r="59" fill="#ff753e" />
            <defs>
              <path
                id="ring"
                d="M60 60m-43 0a43 43 0 1 1 86 0a43 43 0 1 1-86 0"
              />
            </defs>
            <text>
              <textPath href="#ring" textLength="270">
                FIND A FRIEND • GIVE A HOME •{" "}
              </textPath>
            </text>
            <path fill="currentColor" d="M32 57 60 32l28 25h-7v28H39V57z" />
            <path
              fill="#ff753e"
              d="M60 76 49 65c-7-9 5-16 11-8 7-8 18-1 11 8z"
            />
          </svg>
          <figcaption>
            <SiteIcon name="paw" size={13} />
            {m.caption}
          </figcaption>
        </figure>
      </section>
      <section className="encounter container">
        <Image
          src="/art/companions.svg"
          alt={m.art}
          width={620}
          height={400}
          unoptimized
        />
        <div>
          <span className="mast">02　 /　 LIFE TOGETHER</span>
          <h2>
            {locale === "en"
              ? "What does a day together look like?"
              : "如果一起生活，會是什麼樣子？"}
          </h2>
          <p>
            {locale === "en"
              ? "A long walk at dusk, or a quiet afternoon by the window? Start with the rhythms of your own day."
              : "傍晚一起走很長的路，還是在窗邊安靜度過午後？從你的日常作息，找出適合一起生活的夥伴。"}
          </p>
          <Link className="secondary" href="/match">
            {m.secondary} <SiteIcon name="arrow" size={18} />
          </Link>
        </div>
      </section>
      <section className="features">
        <div className="container">
          <span className="mast">03　 /　 TAKE PART</span>
          <h2>{m.featured}</h2>
          <div className="feature-grid">
            {features.map(([href, icon], i) => (
              <Link
                prefetch={false}
                key={href}
                href={href}
                className={"feature feature-" + i}
              >
                <span className="feature-icon">
                  <SiteIcon name={icon} size={32} />
                </span>
                <div>
                  <h3>{m.featureTitle[i]}</h3>
                  <p>{m.featureText[i]}</p>
                </div>
                <span className="feature-arrow">
                  <SiteIcon name="arrow" size={16} />
                </span>
              </Link>
            ))}
          </div>
        </div>
      </section>
      <HomeExtras />
    </div>
  );
}

export const generateMetadata = pageTitle("首頁", "Home");
