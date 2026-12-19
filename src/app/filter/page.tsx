import { petPhotos } from "@/lib/pet-photos";
import Link from "next/link";
import Image from "next/image";
import { db } from "@/server/db";
import { siteLanguage } from "@/components/site-messages";
import { swipeText } from "@/features/swipe/messages";
import { ageLabel, display } from "@/lib/display";
import { pageTitle } from "@/server/pageTitle";
import "./filter.css";
export const generateMetadata = pageTitle("條件篩選", "Filter pets");
export default async function Filter({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const q = await searchParams,
    { locale } = await siteLanguage(),
    en = locale === "en",
    t = swipeText(en),
    l = (z: string, e: string) => (en ? e : z);
  const cities = await db.shelter.findMany({
    where: { disabledAt: null },
    distinct: ["city"],
    select: { city: true },
    orderBy: { city: "asc" },
  });
  const options: Record<string, Record<string, string>> = {
    species: { CAT: t.cat, DOG: t.dog },
    city: Object.fromEntries(
      cities.filter((c) => c.city).map((c) => [c.city, display(c.city, en)]),
    ),
    age: { baby: t.baby, young: t.young, adult: t.adult, senior: t.senior },
    size: { S: t.small, M: t.medium, L: t.large },
    sex: { M: t.male, F: t.female },
  };
  const labels: Record<string, string> = {
    species: t.species,
    city: t.city,
    age: t.age,
    size: t.size,
    sex: t.sex,
  };
  const params = new URLSearchParams();
  for (const key of Object.keys(options)) {
    const v = q[key];
    if (typeof v === "string" && Object.hasOwn(options[key], v))
      params.set(key, v);
  }
  const get = (k: string) => params.get(k) ?? undefined;
  const ranges = {
    baby: { gte: 0, lt: 6 },
    young: { gte: 6, lt: 24 },
    adult: { gte: 24, lt: 84 },
    senior: { gte: 84 },
  };
  const where = {
    status: "AVAILABLE" as const,
    moderationStatus: "VISIBLE" as const,
    species: get("species") as "CAT" | "DOG" | undefined,
    sex: get("sex") as "M" | "F" | undefined,
    size: get("size") as "S" | "M" | "L" | undefined,
    ageMonths: ranges[get("age") as keyof typeof ranges],
    shelter: {
      disabledAt: null,
      ...(get("city") ? { city: get("city") } : {}),
    },
  };
  const count = await db.pet.count({ where }),
    pages = Math.max(1, Math.ceil(count / 12)),
    page = Math.min(pages, Math.max(1, Math.trunc(Number(q.page)) || 1));
  const pets = await db.pet.findMany({
    where,
    orderBy: { id: "asc" },
    skip: (page - 1) * 12,
    take: 12,
    select: {
      id: true,
      name: true,
      photoUrls: true,
      ageMonths: true,
      isDemo: true,
      shelter: { select: { city: true } },
    },
  });
  const url = (n: number) =>
    "/filter?" +
    new URLSearchParams({ ...Object.fromEntries(params), page: String(n) });
  return (
    <section className="container pet-search">
      <h1>{l("條件篩選", "Filter pets")}</h1>
      <p>
        {l(
          "只列出符合所選條件的待領養毛孩，不採用滑卡紀錄。想依生活習慣找伴？",
          "See available pets by criteria alone. Prefer suggestions based on your routine?",
        )}{" "}
        <Link href="/match">{l("做智慧配對", "Try smart matching")}</Link>
      </p>
      <form action="/filter" key={params.toString()}>
        {Object.entries(options).map(([key, values]) => (
          <label key={key}>
            {labels[key]}
            <select name={key} defaultValue={get(key) ?? ""}>
              <option value="">{t.any}</option>
              {Object.entries(values).map(([v, label]) => (
                <option key={v} value={v}>
                  {label}
                </option>
              ))}
            </select>
          </label>
        ))}
        <button className="primary">{l("查看結果", "Show results")}</button>
        <Link href="/filter">{l("清除條件", "Reset")}</Link>
      </form>
      <h2>
        {l("符合條件的毛孩", "Matching pets")} · {count}
      </h2>
      {!count && (
        <p>
          {l(
            "試著放寬一項條件，或選擇其他縣市。",
            "Try fewer filters or another city.",
          )}
        </p>
      )}
      <div className="pet-results">
        {pets.map((p) => (
          <Link key={p.id} href={"/pets/" + p.id}>
            <Image
              unoptimized
              src={petPhotos(p.photoUrls)[0]}
              width={360}
              height={250}
              alt=""
            />
            <strong>{display(p.name, en)}</strong>
            <span>
              {display(p.shelter.city, en)} ·{" "}
              {p.ageMonths < 0
                ? l("年齡未知", "Age unknown")
                : ageLabel(p.ageMonths, en)}{" "}
              {p.isDemo && l(" · 示意照", " · Illustrative photo")}
            </span>
          </Link>
        ))}
      </div>
      <nav>
        {page > 1 && (
          <Link href={url(page - 1)}>{l("上一頁", "Previous")}</Link>
        )}{" "}
        {page} / {pages}{" "}
        {page < pages && (
          <Link href={url(page + 1)}>{l("下一頁", "Next")}</Link>
        )}{" "}
        · <Link href="/discover">{l("滑卡探索", "Swipe through pets")}</Link>
      </nav>
    </section>
  );
}
