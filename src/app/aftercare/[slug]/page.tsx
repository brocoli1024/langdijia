import { pageTitle } from "@/server/pageTitle";
import Link from "next/link";
import { notFound } from "next/navigation";
import { siteLanguage } from "@/components/site-messages";
import { getArticle } from "@/lib/aftercare/articles";
import "@/features/aftercare/care.css";
export default async function CareArticle({
  params,
}: {
  params: Promise<{ slug: string }>;
}) {
  const { slug } = await params,
    [article, { locale }] = await Promise.all([
      getArticle(slug),
      siteLanguage(),
    ]);
  if (!article) notFound();
  const en = locale === "en",
    content = en ? article.en : article.zh;
  return (
    <div className="reading care-reading">
      <Link href="/aftercare">
        {en ? "Back to the care library" : "返回照護知識庫"}
      </Link>
      <h1>{content.title}</h1>
      <p>
        {en ? "Updated" : "更新日期"}{" "}
        <time dateTime={article.updatedAt}>{article.updatedAt}</time>
      </p>
      {content.sections.map((section) => (
        <section key={section.question}>
          <h2>{section.question}</h2>
          <p>{section.answer}</p>
        </section>
      ))}
      <p>
        <Link href="/aftercare/ask">
          {en ? "Ask a care question" : "前往照護問答"}
        </Link>
      </p>
      <footer>
        <p>
          {article.reviewedBy === "unreviewed"
            ? en
              ? "Sample content awaiting veterinary review."
              : "示範內容，尚未經獸醫審閱。"
            : (en ? "Reviewed by " : "審閱者 ") + article.reviewedBy}
        </p>
        <p>
          {en
            ? "General information only. This does not replace a veterinary diagnosis."
            : "一般資訊，不能取代獸醫診斷。"}
        </p>
      </footer>
    </div>
  );
}

export const generateMetadata = pageTitle("照護文章", "Aftercare article");
