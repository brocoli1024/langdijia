const DAY = 86400000;
export const dayKey = (date = new Date()) =>
  new Date(date.getTime() + 8 * 3600000).toISOString().slice(0, 10);
export const dayStart = (date = new Date()) =>
  new Date(dayKey(date) + "T00:00:00+08:00");
export function streak(days: string[], today: string) {
  const seen = new Set(days);
  let n = 0;
  while (
    seen.has(new Date(Date.parse(today) - n * DAY).toISOString().slice(0, 10))
  )
    n++;
  return n;
}
export function availableReward(wanted: number, earned: number, cap: number) {
  return Math.max(0, Math.min(wanted, cap - earned));
}
export function badges(checkins: number, days: number, total: number) {
  return [
    ...(checkins ? ["first_checkin"] : []),
    ...(days >= 7 ? ["streak_7"] : []),
    ...(total >= 1000 ? ["meals_10"] : []),
    ...(total >= 10000 ? ["meals_100"] : []),
  ];
}
export function randomAt(seed: string, i: number) {
  let x = 2166136261;
  for (const c of seed + ":" + i) x = Math.imul(x ^ c.charCodeAt(0), 16777619);
  x ^= x >>> 16;
  x = Math.imul(x, 0x45d9f3b);
  return (x >>> 0) / 4294967296;
}
export function food(seed: string, i: number) {
  return {
    lane: Math.floor(randomAt(seed, i * 2) * 3),
    bad: randomAt(seed, i * 2 + 1) < 0.2,
  };
}
export function deck(seed: string, pairs: number) {
  const cards = Array.from({ length: pairs * 2 }, (_, i) => i % pairs);
  for (let i = cards.length - 1; i > 0; i--) {
    const j = Math.floor(randomAt(seed, i) * (i + 1));
    [cards[i], cards[j]] = [cards[j], cards[i]];
  }
  return cards;
}
export type Move = { at: number; v: number };
export function verifyGame(
  game: string,
  seed: string,
  events: Move[],
  elapsed: number,
) {
  if (
    elapsed < 0 ||
    elapsed > 900000 ||
    events.some(
      (e, i) =>
        !Number.isInteger(e.at) ||
        !Number.isInteger(e.v) ||
        e.at < 0 ||
        e.at > elapsed + 300 ||
        (i > 0 && e.at - events[i - 1].at < 70),
    )
  )
    return { valid: false, score: 0, reward: 0 };
  if (game === "catch") {
    let end = 60000,
      score = 0,
      lane = 1,
      pos = 0;
    if (events.some((e) => e.v < 0 || e.v > 2))
      return { valid: false, score: 0, reward: 0 };
    for (let i = 0; (i + 1) * 1000 <= Math.min(elapsed + 300, end); i++) {
      while (pos < events.length && events[pos].at <= (i + 1) * 1000)
        lane = events[pos++].v;
      const drop = food(seed, i);
      if (lane === drop.lane) {
        if (drop.bad) end -= 2000;
        else score += 10;
      }
    }
    return {
      valid: elapsed + 300 >= end,
      score,
      reward: Math.min(30, Math.floor(score / 10)),
    };
  }
  const pairs = Number(game.split("-")[1]);
  if (![3, 5, 8].includes(pairs)) return { valid: false, score: 0, reward: 0 };
  const cards = deck(seed, pairs),
    done = new Set<number>();
  let first: number | null = null;
  for (const { v } of events) {
    if (v < 0 || v >= cards.length || done.has(v) || v === first)
      return { valid: false, score: 0, reward: 0 };
    if (first === null) {
      first = v;
      continue;
    }
    if (cards[v] === cards[first]) {
      done.add(v);
      done.add(first);
    }
    first = null;
  }
  const valid = done.size === cards.length;
  return {
    valid,
    score: done.size,
    reward: valid
      ? Math.max(
          10,
          30 -
            Math.floor((events.length - 2 * pairs) / 2) -
            Math.floor(elapsed / 30000),
        )
      : 0,
  };
}
