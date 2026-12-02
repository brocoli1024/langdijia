import { pageTitle } from "@/server/pageTitle";
import { GuideBack } from "@/features/guides/GuideBack";
import { GuideQA } from "@/features/guides/GuideQA";
import Link from "next/link";
import { siteLanguage } from "../../components/site-messages";
import { guideSlugs, readGuide } from "../../features/guides/articles";
export default async function Guides() {
  const { m, locale } = await siteLanguage();
  const articles = await Promise.all(
    guideSlugs.map((slug) => readGuide(slug, locale)),
  );
  return (
    <div className="reading adoption-guide">
      <GuideBack fallback="/" english={locale === "en"} />
      <h1>{m.guide}</h1>
      <nav className="pm-links">
        <Link href="/aftercare">
          {locale === "en" ? "Aftercare library" : "領養後照護知識庫"}
        </Link>
        <Link href="/aftercare/ask">
          {locale === "en" ? "Ask a care question" : "照護問答"}
        </Link>
        <Link href="/stories">
          {locale === "en" ? "Adoption stories" : "後來的故事"}
        </Link>
      </nav>
      <GuideQA english={locale === "en"} />
      {articles.map(
        (article, i) =>
          article && (
            <section key={guideSlugs[i]}>
              <h2>
                <Link href={"/guides/" + guideSlugs[i]}>{article.title}</Link>
              </h2>
              <p>{article.intro}</p>
            </section>
          ),
      )}
    </div>
  );
}

export const generateMetadata = pageTitle("領養指南", "Adoption guides");
