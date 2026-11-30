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
    <main className="reading">
      <GuideRead slug={slug} />
      <Link href="/guides">{m.guide}</Link>
      <h1>{article.title}</h1>
      <p>{article.intro}</p>
      {article.body.map((text) =>
        text.startsWith("## ") ? (
          <h2 key={text}>{text.slice(3)}</h2>
        ) : (
          <p key={text}>{text}</p>
        ),
      )}
      <Link className="primary" href="/discover">
        {m.primary}
      </Link>
    </main>
  );
}
