import { readFile, readdir } from "node:fs/promises";
import path from "node:path";

export type CareSpecies = "CAT" | "DOG" | "BOTH";
export type CareSection = { question: string; answer: string };
export type CareArticle = {
  slug: string;
  species: CareSpecies;
  stage: string;
  topic: string;
  updatedAt: string;
  reviewedBy: string;
  zh: { title: string; sections: CareSection[] };
  en: { title: string; sections: CareSection[] };
};

const directory = path.join(process.cwd(), "content", "aftercare");
export function parseArticle(raw: string): CareArticle {
  const parts = raw
    .replaceAll("\r\n", "\n")
    .trim()
    .split(/^---\s*$/m);
  const meta = Object.fromEntries(
    parts[1]
      .trim()
      .split("\n")
      .map((line) => {
        const split = line.indexOf(":");
        return [line.slice(0, split), line.slice(split + 1).trim()];
      }),
  );
  const sections = parts[2]
    .split(/^# /m)
    .slice(1)
    .map((block) => {
      const [heading, ...body] = block.trim().split(/^## /m);
      return {
        title: heading.trim(),
        sections: body.map((text) => {
          const [question, answer] = text.trim().split(/\n\s*\n/);
          if (!question || !answer)
            throw new Error("Incomplete aftercare content in " + meta.slug);
          return { question, answer };
        }),
      };
    });
  if (
    !/^[a-z0-9-]+$/.test(meta.slug) ||
    !["CAT", "DOG", "BOTH"].includes(meta.species) ||
    !meta.stage ||
    !meta.topic ||
    !meta.updatedAt ||
    !meta.reviewedBy ||
    sections.length !== 2 ||
    !sections[0].sections.length ||
    sections[0].sections.length !== sections[1].sections.length
  )
    throw new Error("Invalid aftercare article " + meta.slug);
  return {
    slug: meta.slug,
    species: meta.species as CareSpecies,
    stage: meta.stage,
    topic: meta.topic,
    updatedAt: meta.updatedAt,
    reviewedBy: meta.reviewedBy,
    zh: sections[0],
    en: sections[1],
  };
}
export async function getArticle(slug: string) {
  if (!/^[a-z0-9-]{1,80}$/.test(slug)) return null;
  try {
    return parseArticle(
      await readFile(path.join(directory, slug + ".md"), "utf8"),
    );
  } catch (e) {
    if ((e as NodeJS.ErrnoException).code === "ENOENT") return null;
    throw e;
  }
}
export async function getArticles() {
  const files = (await readdir(directory))
    .filter((f) => f.endsWith(".md"))
    .sort();
  return Promise.all(
    files.map(async (file) =>
      parseArticle(await readFile(path.join(directory, file), "utf8")),
    ),
  );
}
