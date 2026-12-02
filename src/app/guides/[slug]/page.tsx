import { GuideBack } from "@/features/guides/GuideBack";
import { GuideQA } from "@/features/guides/GuideQA";
import { GuideRead } from "@/components/GuideRead";
import { currentUser } from "@/server/session";
import { db } from "@/server/db";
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
  const user = await currentUser();
  const claimed =
    user &&
    (await db.taskCompletion.findUnique({
      where: { idempotencyKey: user.id + ":read_guide:" + slug },
    }));
  return (
    <div className="reading adoption-guide">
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
      <GuideRead
        key={slug}
        slug={slug}
        english={locale === "en"}
        signedIn={!!user}
        claimed={!!claimed}
      />
      <GuideQA english={locale === "en"} slug={slug} />
      <Link href="/guides">
        {locale === "en" ? "All adoption guides" : "查看全部領養指南"}
      </Link>
      <p>
        <Link className="primary" href="/discover">
          {m.primary}
        </Link>
      </p>
    </div>
  );
}

export async function generateMetadata({
  params,
}: {
  params: Promise<{ slug: string }>;
}) {
  return {
    title: (await readGuide((await params).slug, (await siteLanguage()).locale))
      ?.title,
  };
}
