import { pageTitle } from "@/server/pageTitle";
import Link from "next/link";
import { siteLanguage } from "@/components/site-messages";
import { getArticles } from "@/lib/aftercare/articles";
import "@/features/aftercare/care.css";
export default async function CareLibrary() {
  const [{ locale }, articles] = await Promise.all([
    siteLanguage(),
    getArticles(),
  ]);
  const en = locale === "en";
  return (
    <div className="reading care-reading">
      <Link href="/guides">
        {en ? "Back to adoption guides" : "返回領養指南"}
      </Link>
      <h1>{en ? "Aftercare library" : "領養後照護知識庫"}</h1>
      <p>
        <Link href="/aftercare/ask">
          {en ? "Ask a care question" : "前往照護問答"}
        </Link>
      </p>
      {(["CAT", "DOG", "BOTH"] as const).map((species) => (
        <section key={species}>
          <h2>
            {
              {
                CAT: en ? "Life with cats" : "與貓生活",
                DOG: en ? "Life with dogs" : "與狗生活",
                BOTH: en ? "For cats and dogs" : "貓狗通用",
              }[species]
            }
          </h2>
          <ul>
            {articles
              .filter((a) => a.species === species)
              .map((a) => (
                <li key={a.slug}>
                  <Link href={"/aftercare/" + a.slug}>
                    {en ? a.en.title : a.zh.title}
                  </Link>
                </li>
              ))}
          </ul>
        </section>
      ))}
    </div>
  );
}

export const generateMetadata = pageTitle("照護知識庫", "Aftercare");
