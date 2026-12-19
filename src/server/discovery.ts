import { petPhotos } from "@/lib/pet-photos";
import { cookies } from "next/headers";
import { currentUser } from "./session";
import { db } from "./db";
import { item, profile, popularity, rank } from "../lib/recommender";
import { z } from "zod";
import { preferenceWindows, inWindows } from "./personalization";
import { sameCity, allowed, bonus, type Options } from "@/lib/adoption-options";
export const filters = z.object({
  count: z.coerce.number().int().min(1).max(20).default(10),
  sex: z.enum(["M", "F"]).optional(),
  species: z.enum(["CAT", "DOG"]).optional(),
  size: z.enum(["S", "M", "L"]).optional(),
  city: z.string().max(24).optional(),
  age: z.enum(["baby", "young", "adult", "senior"]).optional(),
  exclude: z.string().max(1000).optional(),
});
export type Owner =
  { userId: string; anonId?: never } | { anonId: string; userId?: never };
export async function owner(): Promise<Owner> {
  const user = await currentUser();
  if (user) return { userId: user.id };
  const jar = await cookies();
  let id = jar.get("paw_anon")?.value;
  if (!id || !z.uuid().safeParse(id).success) {
    id = crypto.randomUUID();
    jar.set("paw_anon", id, {
      httpOnly: true,
      sameSite: "lax",
      path: "/",
      secure:
        process.env.NODE_ENV === "production" &&
        process.env.AUTH_URL?.startsWith("https:") === true,
      maxAge: 2592000,
    });
  }
  return { anonId: id };
}
export const sameOrigin = (r: Request) => {
  const origin = r.headers.get("origin");
  if (!origin) return false;
  try {
    const sent = new URL(origin),
      expected = new URL(r.url);
    return (
      sent.protocol === expected.protocol &&
      (sent.host === expected.host || sent.host === r.headers.get("host"))
    );
  } catch {
    return false;
  }
};
const loadGroups = () =>
  db.swipeEvent.groupBy({
    by: ["petId", "action"],
    where: { undo: null },
    _count: true,
  });
let cachedGroups:
  | { expires: number; value: Promise<Awaited<ReturnType<typeof loadGroups>>> }
  | undefined;
function popularGroups() {
  if (!cachedGroups || Date.now() >= cachedGroups.expires)
    cachedGroups = {
      expires: Date.now() + 30000,
      value: Promise.resolve(loadGroups()).catch((e) => {
        cachedGroups = undefined;
        throw e;
      }),
    };
  return cachedGroups.value;
}
export async function discover(
  who: Owner,
  f: z.infer<typeof filters>,
  options: Options = {},
) {
  const [history, settings, all, groups, windows] = await Promise.all([
    db.swipeEvent.findMany({
      where: { ...who, undo: null },
      select: { petId: true, createdAt: true, action: true, dwellMs: true },
    }),
    who.userId
      ? db.preferenceProfile.findUnique({ where: { userId: who.userId } })
      : null,
    db.pet.findMany({
      include: {
        shelter: { select: { city: true, name: true, disabledAt: true } },
      },
    }),
    popularGroups(),
    who.userId ? preferenceWindows(who.userId) : null,
  ]);
  const allItems = new Map(all.map((p) => [p.id, item(p)]));
  const seen = new Set([
    ...history.map((e) => e.petId),
    ...(f.exclude ?? "").split(","),
  ]);
  const eligible = all.filter(
    (p) =>
      p.status === "AVAILABLE" &&
      p.moderationStatus === "VISIBLE" &&
      !p.shelter.disabledAt &&
      !seen.has(p.id) &&
      allowed(p, options) &&
      (!f.sex || f.sex === p.sex) &&
      (!f.species || f.species === p.species) &&
      (!f.size || f.size === p.size) &&
      (!f.city || sameCity(p.shelter.city, f.city)) &&
      (!f.age ||
        f.age ===
          (p.ageMonths < 0
            ? "unknown"
            : p.ageMonths < 6
              ? "baby"
              : p.ageMonths < 24
                ? "young"
                : p.ageMonths < 84
                  ? "adult"
                  : "senior")),
  );
  const active =
    settings?.personalizationEnabled === false
      ? []
      : history.filter(
          (e) =>
            (!settings?.resetAt || e.createdAt >= settings.resetAt) &&
            (!windows || inWindows(e.createdAt, windows)),
        );
  const liked = Array.from(
    new Set(active.filter((e) => e.action !== "PASS").map((e) => e.petId)),
  );
  const counts = new Map<string, { n: number; positive: number }>();
  for (const g of groups) {
    const v = counts.get(g.petId) ?? { n: 0, positive: 0 };
    v.n += g._count;
    if (g.action !== "PASS") v.positive += g._count;
    counts.set(g.petId, v);
  }
  const popular = new Map(
    Array.from(counts, ([id, v]) => [id, popularity(v.positive, v.n)]),
  );
  const cf = new Map<string, Map<string, number>>();
  if (liked.length) {
    const rows = await db.petSimilarity.findMany({
      where: { petId: { in: liked } },
    });
    for (const r of rows) {
      const row = cf.get(r.petId) ?? new Map();
      row.set(r.otherPetId, r.score);
      cf.set(r.petId, row);
    }
  }
  const sorted =
    settings?.personalizationEnabled === false
      ? eligible
          .map((p) => allItems.get(p.id)!)
          .map((item) => ({
            item,
            score: (popular.get(item.id) ?? 0.5) + item.welfare,
            strategy: "welfare",
            reasons: item.tokens
              .filter((t) => t.startsWith("品種=") || t.startsWith("毛色="))
              .slice(0, 2),
          }))
          .sort((a, b) => b.score - a.score)
          .slice(0, f.count)
      : rank(
          eligible.map((p) => allItems.get(p.id)!),
          profile(active, allItems),
          active.length,
          liked,
          cf,
          popular,
          f.count,
        );
  const byId = new Map(eligible.map((p) => [p.id, p]));
  if (Object.keys(options).length) {
    const scores = sorted.map((r) => bonus(byId.get(r.item.id)!, options));
    if (new Set(scores).size > 1) {
      sorted.forEach((r, i) => {
        r.score += scores[i];
      });
      sorted.sort((a, b) => b.score - a.score);
    }
  }
  if (sorted.length)
    await db.impression.createMany({
      data: sorted.map((r) => ({
        ...who,
        petId: r.item.id,
        score: r.score,
        strategy: r.strategy,
        reasons: JSON.stringify(r.reasons),
      })),
    });
  return sorted.map((r) => {
    const p = byId.get(r.item.id)!;
    return {
      id: p.id,
      name: p.name,
      breed: p.breed,
      sex: p.sex,
      ageMonths: p.ageMonths,
      size: p.size,
      city: p.shelter.city,
      shelter: p.shelter.name,
      photos: petPhotos(p.photoUrls),
      tags: [
        ...(JSON.parse(p.coatColors) as string[]),
        p.coatLength,
        p.coatPattern,
      ],
      reasons: r.reasons,
      source:
        r.strategy === "explore"
          ? "explore"
          : f.species || f.city || f.size || f.age
            ? "filter"
            : "ranked",
    };
  });
}
export interface RecommenderService {
  discover: typeof discover;
}
export const recommenderService: RecommenderService = { discover };
export type Card = Awaited<ReturnType<typeof discover>>[number];
