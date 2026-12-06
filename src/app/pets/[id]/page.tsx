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
  const [p, fund, points, recent, favorite] = await Promise.all([
    db.pet.findUnique({ where: { id }, include: { shelter: true } }),
    db.donationAllocation.aggregate({
      where: { petId: id, donation: { status: "PAID" } },
      _sum: { amount: true },
    }),
    db.pointLedger.aggregate({ where: { petId: id }, _sum: { delta: true } }),
    db.pointLedger.findMany({
      where: { petId: id },
      orderBy: { createdAt: "desc" },
      take: 4,
      select: { user: { select: { nickname: true, leaderboardOptIn: true } } },
    }),
    who ? db.favorite.findFirst({ where: { ...who, petId: id } }) : null,
  ]);
  if (!p) notFound();
  const listing = await db.rehome.findUnique({
    where: { petId: id },
    include: {
      media: { select: { id: true, mime: true }, orderBy: { position: "asc" } },
    },
  });
  if (listing?.status === "WITHDRAWN") notFound();
  const value = points._sum.delta ?? 0,
    raised = fund._sum.amount ?? 0,
    goal = p.fundGoal,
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
              src={JSON.parse(p.photoUrls)[0]}
              alt={localize(p.name)}
              width={512}
              height={468}
            />
            <figcaption>
              {p.isDemo && t.demo}　{localize(p.shelter.city)} /{" "}
              {localize(p.shelter.name)}
            </figcaption>
          </figure>
          <div className="pet-actions">
            <FavoriteButton initial={!!favorite} petId={id} t={t} />
            <SharePet petId={id} />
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
            {p.status === "AVAILABLE" && (
              <Link className="primary" href={"/adopt/" + id + "/apply"}>
                {t.apply}
              </Link>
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
          <details>
            <summary>
              {jar.get("NEXT_LOCALE")?.value === "en"
                ? "Past simulated donations"
                : "過往模擬捐款"}
            </summary>
            <p>
              NT$ {raised.toLocaleString()} / {goal.toLocaleString()}
            </p>
            <progress
              aria-label={t.fund}
              value={Math.min(goal, raised)}
              max={goal}
            />
            <div className="pet-actions">
              <Link href={"/donate?petId=" + id}>{t.fund}</Link>
            </div>
          </details>
          <section>
            <h2>
              <i className="meal-bowl" aria-hidden /> {t.bowl}
            </h2>
            <p>
              {Math.floor(
                value / (Number(process.env.KIBBLE_POINTS_PER_MEAL) || 100),
              )}{" "}
              {t.meals} / {value} {t.points}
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
