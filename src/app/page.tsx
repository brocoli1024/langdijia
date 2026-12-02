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
  const { m } = await siteLanguage();
  return (
    <div className="home">
      <section className="hero container">
        <div className="hero-copy">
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
            src="/art/companions.svg"
            alt={m.art}
            width={620}
            height={400}
            priority
            unoptimized
          />
          <figcaption>
            <SiteIcon name="paw" size={13} />
            {m.caption}
          </figcaption>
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
