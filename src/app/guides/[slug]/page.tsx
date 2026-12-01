import { GuideBack } from "@/features/guides/GuideBack";
import { GuideQA } from "@/features/guides/GuideQA";
import { GuideRead } from "@/components/GuideRead";
import Link from "next/link";
import { notFound } from "next/navigation";
import { siteLanguage } from "../../../components/site-messages";
import { readGuide } from "../../../features/guides/articles";
export default async function Guide({
  params,
}: {
  params: Promise<{ slug: string }>;
}) {
  const { m, locale } = await siteLanguage();
  const { slug } = await params;
  const article = await readGuide(slug, locale);
  if (!article) notFound();
  return (
    <main className="reading adoption-guide">
      <GuideRead slug={slug} />
      <GuideBack fallback="/guides" english={locale === "en"} />
      <h1>{article.title}</h1>
      <p>{article.intro}</p>
      {article.body.map((text) =>
        text.startsWith("## ") ? (
          <h2 key={text}>{text.slice(3)}</h2>
        ) : (
          <p key={text}>{text}</p>
        ),
      )}
      <GuideQA english={locale === "en"} slug={slug} />
      <Link href="/guides">
        {locale === "en" ? "All adoption guides" : "查看全部領養指南"}
      </Link>
      <p>
        <Link className="primary" href="/discover">
          {m.primary}
        </Link>
      </p>
    </main>
  );
}
