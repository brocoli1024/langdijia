import { petPhotos } from "@/lib/pet-photos";
import { recordLabel } from "@/server/recordLabel";
import { pageTitle } from "@/server/pageTitle";
import Link from "next/link";
import Image from "next/image";
import { cookies } from "next/headers";
import { currentUser } from "@/server/session";
import { db } from "@/server/db";
import { swipeText } from "@/features/swipe/messages";
import FavoriteButton from "@/features/swipe/FavoriteButton";
import "@/features/swipe/discovery.css";
export default async function Likes({
  searchParams,
}: {
  searchParams: Promise<{ page?: string; filter?: string }>;
}) {
  const localize = await recordLabel();
  const params = await searchParams;
  const user = await currentUser(),
    superOnly = params.filter === "super",
    page = Math.max(
      1,
      Math.min(10000, Number.parseInt(params.page ?? "1") || 1),
    );
  const jar = await cookies();
  const english = jar.get("NEXT_LOCALE")?.value === "en";
  const t = swipeText(english);
  const anonId = jar.get("paw_anon")?.value;
  const who = user
    ? { userId: user.id }
    : anonId
      ? { anonId, userId: null }
      : null;
  const recent = who
    ? await db.swipeEvent.groupBy({
        by: ["petId"],
        where: {
          ...who,
          undo: null,
          action: superOnly ? "SUPERLIKE" : { in: ["LIKE", "SUPERLIKE"] },
        },
        _max: { createdAt: true },
        orderBy: [{ _max: { createdAt: "desc" } }, { petId: "asc" }],
        skip: (page - 1) * 18,
        take: 19,
      })
    : [];
  const ids = recent.map((row) => row.petId);
  const [pets, saved, superRows] = await Promise.all([
    ids.length ? db.pet.findMany({ where: { id: { in: ids } } }) : [],
    who && ids.length
      ? db.favorite.findMany({
          where: {
            ...who,
            petId: { in: ids },
          },
          select: { petId: true },
        })
      : [],
    who && ids.length && !superOnly
      ? db.swipeEvent.findMany({
          where: {
            ...who,
            undo: null,
            action: "SUPERLIKE",
            petId: { in: ids },
          },
          distinct: ["petId"],
          select: { petId: true },
        })
      : [],
  ]);
  const superIds = new Set(
    superOnly ? ids : superRows.map((row) => row.petId),
  );
  const rows = ids.flatMap((id) =>
    pets.filter((pet) => pet.id === id).map((pet) => ({ pet })),
  );
  const pageHref = (nextPage: number) => {
    const sp = new URLSearchParams();
    if (superOnly) sp.set("filter", "super");
    if (nextPage > 1) sp.set("page", String(nextPage));
    const qs = sp.toString();
    return qs ? `/me/likes?${qs}` : "/me/likes";
  };
  return (
    <section className="discovery-shell">
      <h1>{t.history}</h1>
      <nav className="pet-actions">
        <Link href="/discover">{t.discover}</Link>
        <Link href="/me/favorites">{t.favs}</Link>
      </nav>
      <p>
        {english
          ? "Likes and super likes appear here, newest first."
          : "喜歡和超級喜歡的毛孩會自動出現在這裡，最近喜歡的排在前面。"}
      </p>
      <nav
        className="likes-filter"
        aria-label={english ? "Filter liked pets" : "篩選喜歡紀錄"}
      >
        <Link
          href="/me/likes"
          className={!superOnly ? "likes-tab active" : "likes-tab"}
          aria-current={!superOnly ? "page" : undefined}
        >
          {t.allLikes}
        </Link>
        <Link
          href="/me/likes?filter=super"
          className={superOnly ? "likes-tab active" : "likes-tab"}
          aria-current={superOnly ? "page" : undefined}
        >
          <span aria-hidden="true">★</span> {t.superOnly}
        </Link>
      </nav>
      {!user && (
        <p>
          {english
            ? "Guest history is tied to this browser."
            : "訪客紀錄跟著這個瀏覽器。"}{" "}
          <Link className="secondary" href="/auth/login?next=/me/likes">
            {english ? "Sign in" : "登入帳號"}
          </Link>
        </p>
      )}
      {rows.length ? (
        <div className="fav-list">
          {rows.slice(0, 18).map(({ pet }) => (
            <article key={pet.id}>
              {superIds.has(pet.id) && (
                <span className="superlike-badge">
                  <span aria-hidden="true">★</span> {t.superBadge}
                </span>
              )}
              <Link href={"/pets/" + pet.id}>
                <Image
                  src={petPhotos(pet.photoUrls)[0]}
                  width={256}
                  height={234}
                  alt={localize(pet.name)}
                  unoptimized
                />
                <h2>{localize(pet.name)}</h2>
              </Link>
              <p>{localize(pet.breed)}</p>
              <FavoriteButton
                refresh
                initial={saved.some((row) => row.petId === pet.id)}
                petId={pet.id}
                t={t}
              />
            </article>
          ))}
        </div>
      ) : (
        <p>
          {superOnly
            ? t.emptySuper
            : english
              ? "No likes yet."
              : "還沒有喜歡的毛孩。"}{" "}
          <Link className="secondary" href="/discover">
            {t.discover}
          </Link>
        </p>
      )}
      <nav className="pet-actions">
        {page > 1 && <Link href={pageHref(page - 1)}>{t.back}</Link>}
        {rows.length > 18 && <Link href={pageHref(page + 1)}>{t.more}</Link>}
      </nav>
    </section>
  );
}

export const generateMetadata = pageTitle("喜歡紀錄", "Liked pets");
