import { readFile } from "node:fs/promises";
import path from "node:path";
export const guideSlugs = [
  "first-steps",
  "starter-kit",
  "microchip",
  "why-adopt",
  "first-week",
];
export async function readGuide(slug: string, locale: string) {
  if (!guideSlugs.includes(slug)) return null;
  const raw = await readFile(
    path.join(process.cwd(), "content/guides", slug + ".md"),
    "utf8",
  );
  const sections = raw.split("<!-- en -->");
  const [title, intro, ...body] = sections[locale === "en" ? 1 : 0]
    .trim()
    .split(/\r?\n\s*\r?\n/);
  return { title: title.replace(/^# /, ""), intro, body };
}
