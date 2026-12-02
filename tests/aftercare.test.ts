import { describe, test, expect, beforeAll } from "vitest";
import { isRedFlag } from "../src/lib/aftercare/redflags";
import { retrieveFaq } from "../src/lib/aftercare/search";
import { faqCorpus } from "../src/lib/aftercare/seed";
import { getArticle, getArticles } from "../src/lib/aftercare/articles";
import { groundedAnswer } from "../src/lib/aftercare/grounded";
import type { FaqItem } from "@prisma/client";
let faqs: FaqItem[];
beforeAll(async () => {
  faqs = await faqCorpus();
});
describe("aftercare red flags", () => {
  test.each([
    "抽搐",
    "我的狗吃了巧克力",
    "誤食洋蔥",
    "吞下葡萄",
    "誤服藥物",
    "狗狗尿不出來",
    "呼吸困難",
    "貓咪呼吸很困難",
    "狗狗呼吸起來越來越吃力",
    "貓吸不到氣",
    "狗吃了布洛芬",
    "普拿疼被狗吞了",
    "我的貓偷吃 Ibuprofen",
    "my dog swallowed paracetamol",
    "持續嘔吐",
    "一直拉肚子",
    "反覆腹瀉",
    "血尿",
    "便便帶血",
    "大量出血",
    "狗在抽筋，砂盆放哪裡",
    "my dog swallowed some tablets",
    "my cat can’t breathe",
    "bloody urine",
    "my dog keeps vomiting",
  ])("flags %s", (q) => expect(isRedFlag(q)).toBe(true));
  test.each([
    "怎麼迎接毛孩回家？",
    "窗戶要怎麼固定？",
    "布洛芬要收在哪裡？",
    "我很難記錄貓咪的呼吸頻率",
    "Which treats can I store in the cupboard?",
  ])("allows %s", (q) => expect(isRedFlag(q)).toBe(false));
});
describe("source-linked aftercare knowledge", () => {
  test("sample corpus has bilingual sources, coverage and review status", async () => {
    const articles = await getArticles();
    expect(articles.length).toBeGreaterThanOrEqual(24);
    for (const species of ["CAT", "DOG"])
      expect(
        articles.filter((a) => a.species === species).length,
      ).toBeGreaterThanOrEqual(10);
    expect(faqs.length).toBeGreaterThanOrEqual(60);
    const ids = new Set();
    for (const f of faqs) {
      expect(ids.has(f.id)).toBe(false);
      ids.add(f.id);
      const a = articles.find((a) => a.slug === f.sourceSlug)!;
      expect(a.reviewedBy).toBe("unreviewed");
      expect(a.zh.sections.some((s) => s.answer === f.answerZh)).toBe(true);
      expect(a.en.sections.some((s) => s.answer === f.answerEn)).toBe(true);
    }
    expect(await getArticle("../README")).toBeNull();
    expect(await getArticle("bogus-slug")).toBeNull();
  });
  test.each([
    ["貓砂盆該放在哪裡？", "CAT", "cat-litter"],
    ["怎麼開始訓練狗狗定點上廁所？", "DOG", "dog-toilet"],
    ["What if my cat walks away during brushing?", "CAT", "cat-coat"],
    ["狗狗獨處會焦慮", "DOG", "dog-alone"],
  ])("ranks %s", (q, species, source) => {
    const selected = retrieveFaq(q, faqs, species);
    expect(selected.length).toBeLessThanOrEqual(3);
    expect(selected[0]?.sourceSlug).toBe(source);
  });
  test.each([
    "我的狗狗可以幫我解微積分嗎",
    "Who won the World Cup?",
    "狗狗怎麼辦",
    " ",
    "股票投資怎麼做",
  ])("declines %s", (q) => expect(retrieveFaq(q, faqs)).toEqual([]));
  test("validates optional provider against retrieved records", async () => {
    const sources = [
      { id: "a", slug: "cat-room", question: "q", answer: "approved A" },
      { id: "b", slug: "cat-room", question: "q2", answer: "approved B" },
    ];
    const payloads: string[] = [];
    const valid = await groundedAnswer(sources, {
      explain: async (p) => {
        payloads.push(p);
        return { sources: [{ id: "b", answer: "approved B" }] };
      },
    });
    expect(valid).toEqual({ kind: "answers", sources: [sources[1]] });
    expect(JSON.parse(payloads[0])).toEqual({ sources });
    for (const r of [
      null,
      { sources: [] },
      { sources: [{ id: "x", answer: "new" }] },
      { sources: [{ id: "a", answer: "extra advice" }] },
    ])
      expect(await groundedAnswer(sources, { explain: async () => r })).toEqual(
        { kind: "answers", sources },
      );
    expect(await groundedAnswer([])).toEqual({ kind: "uncertain" });
  });
});
