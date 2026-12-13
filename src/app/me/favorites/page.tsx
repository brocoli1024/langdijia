import { petPhotos } from "@/lib/pet-photos";
import { recordLabel } from "@/server/recordLabel";
import { pageTitle } from "@/server/pageTitle";
import Link from "next/link";
import Image from "next/image";
import { cookies } from "next/headers";
import { requireUser } from "@/server/session";
import { db } from "@/server/db";
import { swipeText } from "@/features/swipe/messages";
import FavoriteButton from "@/features/swipe/FavoriteButton";
import "@/features/swipe/discovery.css";
export default async function Favorites({
  searchParams,
}: {
  searchParams: Promise<{ page?: string }>;
}) {
  const localize = await recordLabel();
  const user = await requireUser(),
    page = Math.max(
      1,
      Math.min(10000, Number.parseInt((await searchParams).page ?? "1") || 1),
    );
  const t = swipeText((await cookies()).get("NEXT_LOCALE")?.value === "en");
  const rows = await db.favorite.findMany({
    where: { userId: user.id },
    orderBy: [{ createdAt: "desc" }, { id: "desc" }],
    skip: (page - 1) * 18,
    take: 19,
    include: { pet: true },
  });
  return (
    <section className="discovery-shell">
      <h1>{t.favs}</h1>
      <Link prefetch={false} className="secondary" href="/me/likes">
        {t.history}
      </Link>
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
              <FavoriteButton refresh initial petId={pet.id} t={t} />
            </article>
          ))}
        </div>
      ) : (
        <p>
          {t.emptyFav}{" "}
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

export const generateMetadata = pageTitle("我的收藏", "Favorites");
