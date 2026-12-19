import { petPhotos } from "@/lib/pet-photos";
import { ageLabel } from "@/lib/display";
import { recordLabel } from "@/server/recordLabel";
import { Details } from "@/app/rehome/Details";
import "@/app/rehome/flow.css";
import { open } from "@/server/adoption/private-data";
import type { Data } from "@/lib/rehoming";
import { providerTypes } from "@/lib/provider";
import { pageTitle } from "@/server/pageTitle";
import { PetStories } from "@/features/photos/PhotoGallery";
import Image from "next/image";
import Link from "next/link";
import { notFound } from "next/navigation";
import { cookies } from "next/headers";
import { db } from "@/server/db";
import { currentUser } from "@/server/session";
import { SharePet } from "@/components/SharePet";
import FavoriteButton from "@/features/swipe/FavoriteButton";
import { swipeText } from "@/features/swipe/messages";
import "@/features/swipe/discovery.css";
export default async function PetPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const localize = await recordLabel();
  const { id } = await params,
    jar = await cookies(),
    user = await currentUser(),
    t = swipeText(jar.get("NEXT_LOCALE")?.value === "en");
  const who = user
    ? { userId: user.id }
    : jar.get("paw_anon")?.value
      ? { anonId: jar.get("paw_anon")!.value }
      : null;
  const [p, points, recent, favorite] = await Promise.all([
    db.pet.findUnique({ where: { id }, include: { shelter: true } }),

    db.pointLedger.aggregate({ where: { petId: id }, _sum: { delta: true } }),
    db.pointLedger.findMany({
      where: { petId: id },
      orderBy: { createdAt: "desc" },
      take: 4,
      select: { user: { select: { nickname: true, leaderboardOptIn: true } } },
    }),
    who ? db.favorite.findFirst({ where: { ...who, petId: id } }) : null,
  ]);
  if (!p || p.moderationStatus !== "VISIBLE") notFound();
  const listing = await db.rehome.findUnique({
    where: { petId: id },
    include: {
      media: { select: { id: true, mime: true }, orderBy: { position: "asc" } },
    },
  });
  if (listing?.status === "WITHDRAWN") notFound();
  const en = jar.get("NEXT_LOCALE")?.value === "en";
  const shelterDisabled = Boolean(p.shelter.disabledAt);
  const value = points._sum.delta ?? 0,
    status =
      (
        {
          AVAILABLE: t.available,
          PENDING: t.pending,
          ADOPTED: t.adopted,
          HOLD: t.hold,
        } as Record<string, string>
      )[p.status] ?? p.status;
  return (
    <div className="discovery-shell">
      <h1>{localize(p.name)}</h1>
      <div className="pet-detail">
        <div>
          <figure>
            <Image
              priority
              unoptimized
              src={petPhotos(p.photoUrls)[0]}
              alt={localize(p.name)}
              width={512}
              height={468}
            />
            <figcaption>
              {petPhotos(p.photoUrls)[0].startsWith("/pets/portraits/") ? (
                <Link href={"/photo-credits#" + p.id}>{t.demo} ©</Link>
              ) : (
                p.isDemo && t.demo
              )}
              　{localize(p.shelter.city)} / {localize(p.shelter.name)}
            </figcaption>
          </figure>
          <div className="pet-actions">
            <FavoriteButton initial={!!favorite} petId={id} t={t} />
            <SharePet petId={id} />
            {user && (!listing || listing.ownerId !== user.id) && (
              <Link
                className="secondary"
                href={"/report?type=PET&targetId=" + encodeURIComponent(id)}
              >
                {en ? "Report listing" : "檢舉此刊登"}
              </Link>
            )}
            {user && listing && listing.ownerId !== user.id && (
              <Link
                className="secondary"
                href={
                  "/report?type=USER&targetId=" +
                  encodeURIComponent(listing.ownerId) +
                  "&petId=" +
                  encodeURIComponent(id)
                }
              >
                {en ? "Report member" : "檢舉送養會員"}
              </Link>
            )}
          </div>
        </div>
        <div>
          <p>
            {localize(p.breed)} /{" "}
            {p.sex === "F"
              ? t.female
              : p.sex === "M"
                ? t.male
                : t.providers.UNKNOWN}{" "}
            /{" "}
            {p.ageMonths < 0
              ? t.providers.UNKNOWN
              : ageLabel(p.ageMonths, jar.get("NEXT_LOCALE")?.value === "en")}
          </p>
          <p>
            {t.providerType} ·{" "}
            {
              t.providers[
                providerTypes.find((k) => k === p.providerType) ?? "UNKNOWN"
              ]
            }
          </p>
          <div className="pet-tags">
            {[...JSON.parse(p.coatColors), p.coatPattern, p.coatLength].map(
              (a, i) => (
                <span key={i}>{localize(a)}</span>
              ),
            )}
          </div>
          <p>{localize(p.description)}</p>
          {listing?.status === "PUBLISHED" &&
            ["AVAILABLE", "PENDING"].includes(p.status) && (
              <Details
                en={jar.get("NEXT_LOCALE")?.value === "en"}
                a={open<Data>(listing.encrypted)}
                media={listing.media}
              />
            )}
          <p>
            {t.status}　<strong>{status}</strong>
          </p>
          <section>
            <h2>{t.care}</h2>
            <p>
              {[
                p.neutered && t.neutered,
                p.vaccinated && t.vax,
                p.microchipped && t.chip,
                p.specialNeeds && t.special,
              ]
                .filter(Boolean)
                .join(" / ") || "—"}
            </p>
            {p.status === "AVAILABLE" && !shelterDisabled && (
              <Link className="primary" href={"/adopt/" + id + "/apply"}>
                {t.apply}
              </Link>
            )}
            {p.status === "AVAILABLE" && shelterDisabled && (
              <p role="status">
                {en
                  ? "This shelter is currently inactive and not accepting new applications."
                  : "此收容所目前已停用，暫不接受新領養申請。"}
              </p>
            )}
          </section>
          <section>
            <h2>
              {jar.get("NEXT_LOCALE")?.value === "en"
                ? "Corporate Sponsorship"
                : "企業認購"}
            </h2>
            <Link
              href={"/sponsorship?shelterId=" + encodeURIComponent(p.shelterId)}
            >
              {jar.get("NEXT_LOCALE")?.value === "en"
                ? "View this shelter’s supply needs →"
                : "查看這間收容所的物資需求 →"}
            </Link>
          </section>

          <section>
            <h2>
              <i className="meal-bowl" aria-hidden /> {t.bowl}
            </h2>
            <p>
              {value} {t.points} ·{" "}
              {jar.get("NEXT_LOCALE")?.value === "en"
                ? "Virtual support only. No meals, cash or supplies are issued."
                : "僅供虛擬應援，不兌換餐食、現金或物資。"}
            </p>
            {recent.length > 0 && (
              <p>
                {t.recent}　
                {recent
                  .map(
                    (x) =>
                      (x.user?.leaderboardOptIn && x.user.nickname) || t.guest,
                  )
                  .join("、")}
              </p>
            )}
            <div className="pet-actions">
              <Link href={"/play?petId=" + id}>{t.play}</Link>
            </div>
          </section>
        </div>
      </div>
      {p.status === "ADOPTED" && <PetStories petId={id} />}
    </div>
  );
}

export const generateMetadata = pageTitle("毛孩介紹", "Pet profile");
