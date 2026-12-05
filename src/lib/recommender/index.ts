import { config as c } from "./config";

export type PetData = {
  id: string;
  species: string;
  breed: string;
  breedGroup: string;
  coatColors: string;
  coatPattern: string;
  coatLength: string;
  size: string;
  ageMonths: number;
  sex: string;
  energy: number;
  friendliness: number;
  specialNeeds: boolean;
  arrivedAt: Date;
  shelter: { city: string };
};
export type Interaction = {
  petId: string;
  action: string;
  dwellMs: number;
  createdAt: Date;
};
export type Weights = Record<string, number>;
export type Item = {
  id: string;
  tokens: string[];
  welfare: number;
  family: string;
};
export type Ranked = {
  item: Item;
  score: number;
  strategy: string;
  reasons: string[];
};
export const ageGroup = (m: number) =>
  m < 0
    ? "未提供"
    : m < 6
      ? "幼年"
      : m < 24
        ? "青年"
        : m < 84
          ? "成年"
          : "熟齡";
const level = (v: number) => (v < 3 ? "低" : v === 3 ? "中" : "高");
export function item(p: PetData, now = Date.now()): Item {
  const colors: string[] = JSON.parse(p.coatColors);
  const tokens = [
    ["物種", p.species],
    ["品種", p.breed],
    ["品種群", p.breedGroup],
    ...colors.map((v) => ["毛色", v]),
    ["花紋", p.coatPattern],
    ["毛長", p.coatLength],
    ["體型", p.size],
    ["年齡", ageGroup(p.ageMonths)],
    ["性別", p.sex],
    ["活力", level(p.energy)],
    ["親人", level(p.friendliness)],
    ["縣市", p.shelter.city],
  ].map(([k, v]) => k + "=" + v);
  // Joint categorical features distinguish repeated combinations from incidental single attributes.
  for (const color of colors)
    tokens.push("組合=" + p.species + "/" + color + "/" + p.coatLength);
  const factors = [
    now - p.arrivedAt.getTime() > 90 * 86400000,
    p.ageMonths >= 84,
    p.specialNeeds,
    colors.includes("黑色"),
  ];
  return {
    id: p.id,
    tokens,
    family: p.breed + "|" + colors.slice().sort().join(","),
    welfare: Math.min(c.maxWelfare, factors.filter(Boolean).length * 0.04),
  };
}
export function strength(action: string, dwell: number) {
  return action === "SUPERLIKE"
    ? c.superlike
    : action === "LIKE"
      ? c.like
      : dwell >= c.hesitantMs
        ? c.hesitantPass
        : c.pass;
}
export const decay = (days: number) =>
  2 ** (-Math.max(0, days) / c.halfLifeDays);
export function profile(
  events: Interaction[],
  items: Map<string, Item>,
  now = Date.now(),
): Weights {
  const weights: Weights = {};
  for (const e of events) {
    const delta =
      strength(e.action, e.dwellMs) *
      decay((now - e.createdAt.getTime()) / 86400000);
    for (const token of items.get(e.petId)?.tokens ?? [])
      weights[token] = (weights[token] ?? 0) + delta;
  }
  return weights;
}
export function content(tokens: string[], weights: Weights) {
  if (!tokens.length) return 0;
  const ordinary = tokens.filter((t) => !t.startsWith("組合="));
  const soft = (x: number) => x / (Math.abs(x) + c.prior);
  const base =
    ordinary.reduce((sum, t) => sum + soft(weights[t] ?? 0), 0) /
    Math.max(1, ordinary.length);
  const combos = tokens.filter((t) => t.startsWith("組合="));
  const evidence = Math.max(
    0,
    ...Object.entries(weights)
      .filter(([k]) => k.startsWith("組合="))
      .map(([, v]) => Math.abs(v)),
  );
  if (!combos.length || !evidence) return 0.5 + 0.5 * base;
  const combo = Math.max(...combos.map((t) => weights[t] ?? 0));
  const focus = evidence / (evidence + 5);
  const agreement =
    combo === 0
      ? 0
      : Math.sign(combo) * Math.min(1, Math.abs(combo) / evidence);
  return Math.max(
    0,
    Math.min(
      1,
      0.5 +
        0.5 *
          ((1 - focus) * base + focus * soft(evidence) * (2 * agreement - 1)),
    ),
  );
}
export const cfWeight = (n: number) =>
  c.cfMax * Math.min(Math.max(n, 0) / c.matureAt, 1);
export const explorationRate = (n: number) =>
  0.2 - 0.05 * Math.min(Math.max(n, 0) / 100, 1);
export const popularity = (likes: number, total: number) =>
  (likes + 2) / (total + 4);
export function similarities(
  events: { userId: string | null; petId: string; action: string }[],
) {
  const users = new Map<string, Set<string>>(),
    counts = new Map<string, number>(),
    pairs = new Map<string, number>();
  for (const e of events) {
    if (!e.userId || e.action === "PASS") continue;
    const likes = users.get(e.userId) ?? new Set<string>();
    likes.add(e.petId);
    users.set(e.userId, likes);
  }
  for (const likes of users.values()) {
    const ids = Array.from(likes).sort();
    for (let i = 0; i < ids.length; i++) {
      counts.set(ids[i], (counts.get(ids[i]) ?? 0) + 1);
      for (let j = i + 1; j < ids.length; j++) {
        const k = ids[i] + "|" + ids[j];
        pairs.set(k, (pairs.get(k) ?? 0) + 1);
      }
    }
  }
  const result = new Map<string, Map<string, number>>();
  for (const [key, n] of pairs) {
    const [a, b] = key.split("|"),
      score = n / Math.sqrt(counts.get(a)! * counts.get(b)!);
    for (const [id, other] of [
      [a, b],
      [b, a],
    ]) {
      const row = result.get(id) ?? new Map<string, number>();
      row.set(other, score);
      result.set(id, row);
    }
  }
  return result;
}
export function rank(
  items: Item[],
  weights: Weights,
  n: number,
  likes: string[],
  cf: Map<string, Map<string, number>>,
  popular: Map<string, number>,
  limit = 10,
  random = Math.random,
): Ranked[] {
  const fraction = cfWeight(n),
    confidence = n / (n + 8);
  const pool = items.map((i) => {
    const cb = content(i.tokens, weights),
      pop = popular.get(i.id) ?? 0.5;
    const neighbors = likes
      .map((id) => cf.get(id)?.get(i.id) ?? 0)
      .sort((a, b) => b - a)
      .slice(0, 5);
    const collaborative = neighbors.length
      ? neighbors.reduce((a, b) => a + b, 0) / neighbors.length
      : pop;
    const score =
      (1 - fraction) * (confidence * cb + (1 - confidence) * pop) +
      fraction * collaborative +
      i.welfare;
    const reasons = i.tokens
      .filter((k) => !k.startsWith("組合=") && (weights[k] ?? 0) > 0)
      .sort((a, b) => weights[b] - weights[a])
      .slice(0, 2);
    if (reasons.length === 0)
      reasons.push(
        ...i.tokens
          .filter((t) => t.startsWith("品種=") || t.startsWith("毛色="))
          .slice(0, 2),
      );
    return {
      item: i,
      score,
      cb,
      strategy: i.welfare >= 0.08 ? "welfare" : fraction > 0.2 ? "cf" : "cb",
      reasons,
    };
  });
  const selected: Ranked[] = [];
  const exploreCount = Math.floor(limit * explorationRate(n) + random());
  for (let index = 0; index < limit && pool.length; index++) {
    const last = selected.slice(-4),
      family =
        last.length === 4 &&
        last.every((p) => p.item.family === last[0].item.family)
          ? last[0].item.family
          : null;
    let candidates = pool.filter((p) => p.item.family !== family);
    if (!candidates.length) candidates = pool;
    const explore =
      exploreCount > 0 &&
      Math.floor(((index + 1) * exploreCount) / limit) >
        Math.floor((index * exploreCount) / limit);
    let chosen = candidates[0];
    if (explore) {
      const band = [...candidates]
        .sort((a, b) => a.cb - b.cb)
        .slice(0, Math.max(1, Math.ceil(candidates.length / 3)));
      chosen = band[Math.floor(random() * band.length)];
    } else {
      const nearby = last.map((r) => new Set(r.item.tokens));
      let best = -Infinity;
      for (const candidate of candidates) {
        let maxShared = 0;
        for (const previous of nearby) {
          let shared = 0;
          for (const token of candidate.item.tokens)
            if (previous.has(token)) shared++;
          maxShared = Math.max(maxShared, shared);
        }
        const adjusted =
          candidate.score -
          (c.diversity * maxShared) / candidate.item.tokens.length;
        if (adjusted > best) {
          best = adjusted;
          chosen = candidate;
        }
      }
    }
    selected.push({
      ...chosen,
      strategy: explore ? "explore" : chosen.strategy,
    });
    pool.splice(pool.indexOf(chosen), 1);
  }
  return selected;
}
