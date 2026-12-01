import type { PrismaClient } from "@prisma/client";
import { getArticles } from "./articles";

export async function faqCorpus() {
  return (await getArticles()).flatMap((article) =>
    article.zh.sections.map((zh, i) => ({
      id: article.slug + "-" + (i + 1),
      species: article.species,
      sourceSlug: article.slug,
      questionZh: zh.question,
      answerZh: zh.answer,
      questionEn: article.en.sections[i].question,
      answerEn: article.en.sections[i].answer,
      keywords: article.zh.title + " " + article.en.title,
    })),
  );
}
export async function seedAftercareFaq(db: PrismaClient) {
  const items = await faqCorpus();
  await db.$transaction(
    items.map((item) =>
      db.faqItem.upsert({ where: { id: item.id }, create: item, update: item }),
    ),
  );
}
