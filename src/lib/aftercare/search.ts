import type { FaqItem } from "@prisma/client";

const ignore = new Set(
  "如何 怎麼 什麼 需要 一下 怎樣 可以 請問 應該 狗狗 貓咪 我的 毛孩 到底 為什 要怎 麼辦 怎麼辦 的時 時候 家的 需要 how can what which should would could with does this have when about should first start dog cat dogs cats pet pets for the and are any our has who where from into your they its you may day".split(
    " ",
  ),
);
function tokens(input: string) {
  const text = input
    .normalize("NFKC")
    .toLowerCase()
    .replaceAll("猫", "貓")
    .replaceAll("粮", "糧")
    .replace(/(?:貓)?砂盆/g, "貓砂盆")
    .replace(/我的|狗狗|貓咪|毛孩|怎麼辦|請問|應該|如何|怎麼|可以|什麼|放在哪裡|放在哪|在哪裡|要放哪|哪些|的地方/g, " ");
  const result: string[] = [];
  for (const word of text.match(/\p{Script=Han}+|[a-z]{3,}/gu) ?? []) {
    if (/^[a-z]/.test(word)) {
      if (!ignore.has(word)) result.push(word);
      continue;
    }
    for (let i = 0; i < word.length - 1; i++) {
      const pair = word.slice(i, i + 2);
      if (!ignore.has(pair)) result.push(pair);
    }
  }
  return result;
}
export function retrieveFaq(
  question: string,
  items: FaqItem[],
  species?: string,
) {
  const candidates = items.filter(
    (item) =>
      !["CAT", "DOG"].includes(species || "") ||
      item.species === "BOTH" ||
      item.species === species,
  );
  const query = [...new Set(tokens(question))];
  if (!query.length || !candidates.length) return [];
  const docs = candidates.map((item) => {
    const primary = tokens(item.questionZh + " " + item.questionEn);
    const words = [
      ...primary,
      ...primary,
      ...tokens(item.keywords),
      ...tokens(item.answerZh + " " + item.answerEn),
    ];
    const counts = new Map<string, number>();
    words.forEach((t) => counts.set(t, (counts.get(t) ?? 0) + 1));
    return {
      item,
      counts,
      length: words.length,
      primary: new Set([...primary, ...tokens(item.keywords)]),
    };
  });
  const mean = docs.reduce((n, d) => n + d.length, 0) / docs.length;
  const freq = query.map((q) => docs.filter((d) => d.counts.has(q)).length);
  const scored = docs
    .map((d) => {
      let score = 0,
        matched = 0,
        distinctive = false;
      query.forEach((q, i) => {
        const tf = d.counts.get(q) ?? 0;
        if (!tf) return;
        if (d.primary.has(q)) {
          matched++;
          if (freq[i] <= Math.max(2, docs.length / 7)) distinctive = true;
        }
        const idf = Math.log(
          1 + (docs.length - freq[i] + 0.5) / (freq[i] + 0.5),
        );
        score +=
          (idf * (tf * 2.2)) / (tf + 1.2 * (0.25 + (0.75 * d.length) / mean));
      });
      return {
        item: d.item,
        score,
        confident:
          distinctive &&
          (matched >= 2 || query.length <= 4) &&
          matched / query.length >= 0.18,
      };
    })
    .filter((d) => d.confident)
    .sort((a, b) => b.score - a.score || a.item.id.localeCompare(b.item.id));
  return scored
    .filter((d) => d.score >= Math.max(2, scored[0].score * 0.7))
    .slice(0, 3)
    .map((d) => d.item);
}
