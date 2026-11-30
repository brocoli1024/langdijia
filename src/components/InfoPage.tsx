import Link from "next/link";
import en from "../../messages/info.en.json";
import zh from "../../messages/info.zh-TW.json";
import { siteLanguage } from "./site-messages";
export async function InfoPage({ page }: { page: keyof typeof en }) {
  const { locale, m } = await siteLanguage();
  const sections = (locale === "en" ? en : zh)[page];
  return (
    <main className="reading">
      {sections.map(([title, body], i) => (
        <section key={title}>
          {i === 0 ? <h1>{title}</h1> : <h2>{title}</h2>}
          <p>{body}</p>
        </section>
      ))}
      <Link
        className="primary"
        href={page === "privacy" ? "/me/privacy" : "/discover"}
      >
        {page === "privacy" ? m.privacy : m.primary}
      </Link>
    </main>
  );
}
