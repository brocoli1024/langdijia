import { pageTitle } from "@/server/pageTitle";
import Link from "next/link";
import { HomeExtras } from "../features/promo/HomeExtras";
import Image from "next/image";
import { siteLanguage } from "../components/site-messages";
import { SiteIcon, type SiteIconName } from "../components/SiteIcon";

const features: [string, SiteIconName][] = [
  ["/guides", "guide"],
  ["/sponsorship", "supplies"],
  ["/play", "play"],
  ["/promo", "film"],
  ["/filter", "paw"],
  ["/match", "match"],
];

export default async function Home() {
  const { m, locale } = await siteLanguage();
  return (
    <div className="home">
      <section className="hero container">
        <div className="hero-copy">
          <span className="mast" aria-hidden="true">
            LANG DI JIA &nbsp; / &nbsp; ADOPTION JOURNAL
          </span>
          {locale === "zh-TW" ? (
            <h1 className="home-lettering">
              <span>
                下一個
                <b className="home-glyph">
                  家
                  <svg aria-hidden="true" viewBox="0 0 100 24">
                    <path
                      d="M2 21 48 2Q51 0 54 2L98 18 96 21 51 7 4 23Z"
                      fill="currentColor"
                    />
                  </svg>
                </b>
                ，
              </span>
              <span>
                從<em>相遇</em>開始。
              </span>
            </h1>
          ) : (
            <h1>
              {m.hero1}
              <br />
              <em>{m.hero2}</em>
            </h1>
          )}
          <p>{m.intro}</p>
          <div className="hero-actions">
            <Link prefetch={false} className="primary" href="/filter">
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
            src="/art/1108099.jpg"
            alt={m.art}
            width={1920}
            height={1130}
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
        </figure>
      </section>
      <section className="features">
        <div className="container">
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
