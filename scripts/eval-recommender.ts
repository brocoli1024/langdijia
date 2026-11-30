import { writeFile } from "node:fs/promises";
import { db } from "../src/server/db";
import {
  item,
  profile,
  similarities,
  rank,
  popularity,
  content,
  type Item,
} from "../src/lib/recommender";
function rng(seed: number) {
  return () =>
    (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296;
}
async function evaluate() {
  const pets = await db.pet.findMany({
    where: { isDemo: true },
    include: { shelter: { select: { city: true } } },
  });
  const events = await db.swipeEvent.findMany({
    where: { isDemo: true, userId: { not: null }, undo: null },
    select: {
      userId: true,
      petId: true,
      action: true,
      dwellMs: true,
      createdAt: true,
    },
    orderBy: [{ userId: "asc" }, { createdAt: "asc" }],
  });
  const histories = new Map<string, typeof events>();
  for (const e of events) {
    const h = histories.get(e.userId!) ?? [];
    h.push(e);
    histories.set(e.userId!, h);
  }
  if (!histories.size) throw Error("Seed the demo database before evaluating");
  const splits = Array.from(histories.values(), (h) => {
    const k = Math.floor(0.8 * h.length);
    return { train: h.slice(0, k), test: h.slice(k) };
  });
  const training = splits.flatMap((s) => s.train),
    cf = similarities(training);
  const counts = new Map<string, { likes: number; n: number }>();
  for (const e of training) {
    const v = counts.get(e.petId) ?? { likes: 0, n: 0 };
    v.n++;
    if (e.action !== "PASS") v.likes++;
    counts.set(e.petId, v);
  }
  const pop = new Map(
    Array.from(counts, ([k, v]) => [k, popularity(v.likes, v.n)]),
  );
  const referenceTime = Math.max(...training.map((e) => e.createdAt.getTime()));
  const items = new Map(pets.map((p) => [p.id, item(p, referenceTime)]));
  const names = ["隨機", "純熱門", "純內容式", "混合"],
    stats = names.map(() => ({ p: 0, n: 0, seen: new Set<string>(), div: 0 }));
  const random = rng(270512),
    discount = (i: number) => 1 / Math.log2(i + 2);
  function accumulate(order: Item[], positive: Set<string>, index: number) {
    const top = order.slice(0, 10),
      s = stats[index];
    let dcg = 0,
      ideal = 0,
      distance = 0,
      pairs = 0;
    for (const [i, p] of top.entries()) {
      s.seen.add(p.id);
      if (positive.has(p.id)) {
        s.p += 0.1;
        dcg += discount(i);
      }
      if (i < positive.size) ideal += discount(i);
      for (const other of top.slice(0, i)) {
        const union = new Set([...p.tokens, ...other.tokens]);
        distance +=
          1 -
          p.tokens.filter((t) => other.tokens.includes(t)).length / union.size;
        pairs++;
      }
    }
    s.n += ideal ? dcg / ideal : 0;
    s.div += pairs ? distance / pairs : 0;
  }
  for (const { train, test } of splits) {
    const cutoff = train.at(-1)!.createdAt.getTime(),
      w = profile(train, items, cutoff),
      positive = new Set(
        test.filter((e) => e.action !== "PASS").map((e) => e.petId),
      );
    // Only held-out impressions have observable binary relevance. All strategies see the identical candidates.
    const candidates = test.map((e) => items.get(e.petId)!).filter(Boolean);
    accumulate(
      candidates
        .map((p) => ({ p, r: random() }))
        .sort((a, b) => a.r - b.r)
        .map((x) => x.p),
      positive,
      0,
    );
    accumulate(
      [...candidates].sort(
        (a, b) => (pop.get(b.id) ?? 0.5) - (pop.get(a.id) ?? 0.5),
      ),
      positive,
      1,
    );
    accumulate(
      [...candidates].sort(
        (a, b) => content(b.tokens, w) - content(a.tokens, w),
      ),
      positive,
      2,
    );
    accumulate(
      rank(
        candidates,
        w,
        train.length,
        train.filter((e) => e.action !== "PASS").map((e) => e.petId),
        cf,
        pop,
        10,
        random,
      ).map((r) => r.item),
      positive,
      3,
    );
  }
  const count = splits.length,
    namesEn = ["Random", "Popularity", "Content", "Hybrid"],
    rows = names.map(
      (s, i) =>
        "| " +
        s +
        " (" +
        namesEn[i] +
        ") | " +
        [
          stats[i].p / count,
          stats[i].n / count,
          stats[i].seen.size / items.size,
          stats[i].div / count,
        ]
          .map((v) => v.toFixed(4))
          .join(" | ") +
        " |",
    );
  const gain = (i: number) => (stats[3].n / stats[i].n - 1) * 100;
  const examples = pets
    .filter(
      (p) =>
        p.species === "CAT" &&
        p.coatLength === "短毛" &&
        (JSON.parse(p.coatColors) as string[]).includes("橘色"),
    )
    .sort((a, b) => a.id.localeCompare(b.id))
    .slice(0, 10);
  const liked = examples.map((p) => p.id);
  const weights = profile(
    liked.map((petId) => ({
      petId,
      action: "LIKE",
      dwellMs: 1000,
      createdAt: new Date(referenceTime),
    })),
    items,
    referenceTime,
  );
  const candidatePool = Array.from(items.values()).filter(
    (p) => !liked.includes(p.id),
  );
  const scenario = rank(
    candidatePool,
    weights,
    liked.length,
    liked,
    cf,
    pop,
    10,
    rng(270512),
  );
  const orangeCount = scenario.filter(
    (r) =>
      r.item.tokens.includes("物種=CAT") && r.item.tokens.includes("毛色=橘色"),
  ).length;
  const scenarioResult =
    "固定亂數種子 270512。按 ID 選出十隻橘色短毛貓，模擬依序按喜歡並排除已滑過的毛孩。下一批十張卡片中有 " +
    orangeCount +
    " 隻橘色貓；驗收門檻為至少五隻。";
  const report = [
    "# 合成資料推薦評估",
    "",
    "資料為 " +
      count +
      " 位合成使用者、" +
      events.length +
      " 筆互動與 " +
      items.size +
      " 隻示範毛孩。每人依時間留出最後 20% 互動。熱門度與 item-item 相似度只採訓練段。個人化僅使用先前互動及寵物特徵，無 persona 標籤。",
    "",
    "同一使用者的四個策略使用相同留出候選集。LIKE、SUPERLIKE 的二元相關度為 1，PASS 為 0。無正例的使用者計入平均且 NDCG 為 0。Coverage 是推薦過的寵物占全體目錄的比例，多樣性為清單內特徵的平均 Jaccard 距離。隨機基準與探索採固定亂數種子。",
    "",
    "| 策略 | Precision@10 | NDCG@10 | Coverage | 多樣性 |",
    "|---|---:|---:|---:|---:|",
    ...rows,
    "",
    scenarioResult,
    "",
    "混合策略較隨機的 NDCG@10 差異 " +
      gain(0).toFixed(1) +
      "%，較純熱門 " +
      gain(1).toFixed(1) +
      "%。專案目標分別為 +30%、+10%。",
    "",
    "這是合成互動的離線評估。未觀察的曝光並無喜好標籤，本報告只比較留出曝光內的排序。",
    "",
  ].join("\n");
  await writeFile("docs/eval-report.md", report);
  console.log(report);
}
evaluate()
  .catch((e) => {
    console.error(e);
    process.exitCode = 1;
  })
  .finally(() => db.$disconnect());
