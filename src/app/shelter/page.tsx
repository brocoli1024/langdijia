import { managedShelters } from "@/server/session";
import { recordLabel } from "@/server/recordLabel";
import { ProviderSelect } from "@/features/shelter/ProviderSelect";
import { pageTitle } from "@/server/pageTitle";
import { followupLabels } from "@/features/followups/labels";
import { shelterLabels } from "@/features/shelter/labels";
import { label } from "@/features/adoption/labels";
import { OPEN_APPLICATION_STATUSES } from "@/lib/adoption/state";
import { ShelterBowls } from "@/components/ShelterBowls";
import { staff } from "@/server/staff";
import { db } from "@/server/db";
import {
  firstSearchParam,
  matchesPetName,
  normalizePetQuery,
  type SearchParamValue,
} from "@/lib/pet-search";
import Link from "next/link";
import { updatePet } from "./actions";
import { switchShelter } from "./switch";

const DASHBOARD_APPS_LIMIT = 30;

export default async function Shelter({
  searchParams,
}: {
  searchParams: Promise<{
    page?: SearchParamValue;
    created?: SearchParamValue;
    pet?: SearchParamValue;
  }>;
}) {
  const localize = await recordLabel();
  const { m, locale } = await shelterLabels();
  const q = await searchParams;
  const u = await staff(),
    page = Math.max(0, Math.min(100, Number(firstSearchParam(q.page)) || 0)),
    createdId = firstSearchParam(q.created),
    petQuery = normalizePetQuery(q.pet);
  const shelter = await db.shelter.findUnique({
    where: { id: u.shelterId },
    select: { name: true },
  });
  const accessibleShelters = await db.shelter.findMany({
    where: managedShelters(u.id),
    select: { id: true, name: true },
    orderBy: { id: "asc" },
  });
  const appCounts = new Map<string, number>();
  if (accessibleShelters.length > 1) {
    const countRows = await db.adoptionApplication.findMany({
      where: {
        status: { in: [...OPEN_APPLICATION_STATUSES] },
        pet: {
          shelterId: { in: accessibleShelters.map((s) => s.id) },
        },
      },
      select: { pet: { select: { shelterId: true } } },
    });
    for (const row of countRows) {
      appCounts.set(
        row.pet.shelterId,
        (appCounts.get(row.pet.shelterId) ?? 0) + 1,
      );
    }
  }
  const pets = await db.pet.findMany({
    where: { shelterId: u.shelterId },
    skip: page * 10,
    take: 10,
    orderBy: { id: "asc" },
    select: {
      id: true,
      name: true,
      providerType: true,
      status: true,
      childFit: true,
      petFit: true,
    },
  });
  const fetchedApps = await db.adoptionApplication.findMany({
    where: { pet: { shelterId: u.shelterId }, status: { not: "DRAFT" } },
    select: {
      id: true,
      status: true,
      pet: { select: { name: true } },
    },
    orderBy: { updatedAt: "desc" },
    ...(petQuery ? {} : { take: DASHBOARD_APPS_LIMIT }),
  });
  const apps = petQuery
    ? fetchedApps.filter((a) => matchesPetName(a.pet.name, petQuery, localize))
    : fetchedApps;
  const pageHref = (target: number) => {
    const params = new URLSearchParams();
    if (target > 0) params.set("page", String(target));
    if (petQuery) params.set("pet", petQuery);
    const qs = params.toString();
    return qs ? "/shelter?" + qs : "/shelter";
  };
  const created = createdId
    ? await db.pet.findFirst({
        where: { id: createdId, shelterId: u.shelterId },
        select: { id: true, name: true },
      })
    : null;
  return (
    <section className="pm-panel">
      <Link href="/me">{m.back}</Link>
      <h1>{m.dashboard}</h1>
      {shelter && (
        <p>
          <strong>{localize(shelter.name)}</strong> ·{" "}
          {locale === "en"
            ? "Showing only this shelter’s pets and applications."
            : "僅顯示本收容所的毛孩與領養申請。"}
        </p>
      )}
      {accessibleShelters.length > 1 && (
        <form key={u.shelterId} action={switchShelter} className="pm-task">
          <label htmlFor="activeShelter">
            {locale === "en" ? "Active shelter" : "目前管理的收容所"}
            <select
              id="activeShelter"
              name="activeShelter"
              defaultValue={u.shelterId}
            >
              {accessibleShelters.map((s) => {
                const count = appCounts.get(s.id) ?? 0;
                return (
                  <option key={s.id} value={s.id}>
                    {localize(s.name)} (
                    {locale === "en"
                      ? `${count} open ${count === 1 ? "case" : "cases"}`
                      : `${count} 筆未結案`}
                    )
                  </option>
                );
              })}
            </select>
          </label>
          <button type="submit">
            {locale === "en" ? "Switch shelter" : "切換收容所"}
          </button>
        </form>
      )}
      {created && (
        <p role="status">
          {m.published}{" "}
          <Link href={"/pets/" + created.id}>
            {localize(created.name)} · {m.view}
          </Link>
        </p>
      )}
      <nav className="pm-links">
        <Link href="/shelter/pets/new">{m.create}</Link>
        <Link href="/shelter/applications">{m.review}</Link>
        <Link href="/shelter/followups">{followupLabels(locale).staff}</Link>
        <Link href="/shelter/supplies">
          {locale === "en" ? "Supply needs and deliveries" : "物資需求與收貨"}
        </Link>
        <Link href="/shelter/donations">{m.donations} →</Link>
      </nav>
      <h2>{m.apps}</h2>
      <form method="get" className="pm-task">
        {page > 0 && <input type="hidden" name="page" value={String(page)} />}
        <label>
          {locale === "en"
            ? "Search applications by pet name"
            : "依毛孩名字搜尋申請"}
          <input
            type="search"
            name="pet"
            maxLength={60}
            defaultValue={petQuery}
            placeholder={locale === "en" ? "Pet name" : "輸入毛孩名字"}
          />
        </label>
        <div className="pm-game-exit">
          <button>{locale === "en" ? "Search" : "搜尋"}</button>
          {petQuery && (
            <Link href={page > 0 ? "/shelter?page=" + page : "/shelter"}>
              {locale === "en" ? "Clear" : "清除搜尋"}
            </Link>
          )}
        </div>
      </form>
      {apps.length ? (
        apps.map((a) => (
          <p key={a.id}>
            <Link href={"/shelter/applications/" + a.id}>
              {localize(a.pet.name)} · {label(a.status, locale)} →
            </Link>
          </p>
        ))
      ) : (
        <p>
          {petQuery
            ? locale === "en"
              ? "No matching applications."
              : "尚無符合的申請。"
            : m.noApps}
        </p>
      )}
      {!petQuery && (
        <p>
          {apps.length > 0 &&
            (locale === "en"
              ? `Showing up to ${DASHBOARD_APPS_LIMIT} latest applications. `
              : `最多顯示最新 ${DASHBOARD_APPS_LIMIT} 筆申請。`)}
          <Link href="/shelter/applications">
            {locale === "en" ? "View all cases →" : "查看全部案件 →"}
          </Link>
        </p>
      )}
      <ShelterBowls shelterId={u.shelterId} />
      <h2>{m.pets}</h2>
      {pets.map((p) => (
        <form key={p.id} action={updatePet} className="pm-task">
          <input type="hidden" name="id" value={p.id} />
          <label>
            {m.name}
            <input name="name" defaultValue={p.name} required />
          </label>
          <ProviderSelect english={locale === "en"} value={p.providerType} />
          <label>
            {m.status}
            <select name="status" defaultValue={p.status}>
              {[
                "AVAILABLE",
                "PENDING",
                "HOLD",
                "ADOPTED",
                "TRANSFERRED",
                "DECEASED",
              ].map((s) => (
                <option key={s} value={s}>
                  {m[s as keyof typeof m]}
                </option>
              ))}
            </select>
          </label>
          <label>
            <input
              type="checkbox"
              name="childFit"
              defaultChecked={p.childFit === true}
            />
            {locale === "en"
              ? "Assessed as suitable with young children"
              : "已評估適合與幼兒相處"}
          </label>
          <label>
            <input
              type="checkbox"
              name="petFit"
              defaultChecked={p.petFit === true}
            />
            {locale === "en"
              ? "Assessed as suitable with other pets"
              : "已評估適合與其他寵物相處"}
          </label>
          <button>{m.save}</button>
        </form>
      ))}
      <nav>
        {page > 0 && <Link href={pageHref(page - 1)}>{m.previous}　</Link>}
        {pets.length === 10 && (
          <Link href={pageHref(page + 1)}>{m.next} →</Link>
        )}
      </nav>
    </section>
  );
}

export const generateMetadata = pageTitle("收容所後台", "Shelter dashboard");
