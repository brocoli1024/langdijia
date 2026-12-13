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
  searchParams: Promise<{ page?: string }>;
}) {
  const localize = await recordLabel();
  const user = await currentUser(),
    page = Math.max(
      1,
      Math.min(10000, Number.parseInt((await searchParams).page ?? "1") || 1),
    );
  const t = swipeText((await cookies()).get("NEXT_LOCALE")?.value === "en");
  const jar = await cookies();
  const english = jar.get("NEXT_LOCALE")?.value === "en";
  const anonId = jar.get("paw_anon")?.value;
  const recent =
    user || anonId
      ? await db.swipeEvent.groupBy({
          by: ["petId"],
          where: {
            ...(user ? { userId: user.id } : { anonId, userId: null }),
            undo: null,
            action: { in: ["LIKE", "SUPERLIKE"] },
          },
          _max: { createdAt: true },
          orderBy: [{ _max: { createdAt: "desc" } }, { petId: "asc" }],
          skip: (page - 1) * 18,
          take: 19,
        })
      : [];
  const ids = recent.map((row) => row.petId);
  const pets = await db.pet.findMany({ where: { id: { in: ids } } });
  const saved =
    user || anonId
      ? await db.favorite.findMany({
          where: {
            ...(user ? { userId: user.id } : { anonId, userId: null }),
            petId: { in: ids },
          },
          select: { petId: true },
        })
      : [];
  const rows = ids.flatMap((id) =>
    pets.filter((pet) => pet.id === id).map((pet) => ({ pet })),
  );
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
          {english ? "No likes yet." : "還沒有喜歡的毛孩。"}{" "}
          <Link className="secondary" href="/discover">
            {t.discover}
          </Link>
        </p>
      )}
      <nav className="pet-actions">
        {page > 1 && <Link href={"?page=" + (page - 1)}>{t.back}</Link>}
        {rows.length > 18 && <Link href={"?page=" + (page + 1)}>{t.more}</Link>}
      </nav>
    </section>
  );
}

export const generateMetadata = pageTitle("喜歡紀錄", "Liked pets");
