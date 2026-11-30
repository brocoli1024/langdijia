import Link from "next/link";
import { siteLanguage } from "../../components/site-messages";
import { guideSlugs, readGuide } from "../../features/guides/articles";
export default async function Guides() {
  const { m, locale } = await siteLanguage();
  const articles = await Promise.all(
    guideSlugs.map((slug) => readGuide(slug, locale)),
  );
  return (
    <main className="reading">
      <h1>{m.guide}</h1>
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
    </main>
  );
}
