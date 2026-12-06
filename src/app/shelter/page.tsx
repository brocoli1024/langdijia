import { recordLabel } from "@/server/recordLabel";
import { ProviderSelect } from "@/features/shelter/ProviderSelect";
import { pageTitle } from "@/server/pageTitle";
import { followupLabels } from "@/features/followups/labels";
import { shelterLabels } from "@/features/shelter/labels";
import { label } from "@/features/adoption/labels";
import { ShelterBowls } from "@/components/ShelterBowls";
import { staff } from "@/server/staff";
import { db } from "@/server/db";
import Link from "next/link";
import { updatePet } from "./actions";
export default async function Shelter({
  searchParams,
}: {
  searchParams: Promise<{ page?: string; created?: string }>;
}) {
  const localize = await recordLabel();
  const { m, locale } = await shelterLabels();
  const q = await searchParams;
  const u = await staff(),
    page = Math.max(0, Math.min(100, Number((await searchParams).page) || 0));
  const pets = await db.pet.findMany({
    where: { shelterId: u.shelterId },
    skip: page * 10,
    take: 10,
    orderBy: { id: "asc" },
  });
  const apps = await db.adoptionApplication.findMany({
    where: { pet: { shelterId: u.shelterId }, status: { not: "DRAFT" } },
    include: { pet: true },
    orderBy: { updatedAt: "desc" },
    take: 30,
  });
  const created = q.created
    ? await db.pet.findFirst({
        where: { id: q.created, shelterId: u.shelterId },
        select: { id: true, name: true },
      })
    : null;
  return (
    <section className="pm-panel">
      <Link href="/me">{m.back}</Link>
      <h1>{m.dashboard}</h1>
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
      {apps.length ? (
        apps.map((a) => (
          <p key={a.id}>
            <Link href={"/shelter/applications/" + a.id}>
              {localize(a.pet.name)} · {label(a.status, locale)} →
            </Link>
          </p>
        ))
      ) : (
        <p>{m.noApps}</p>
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
        {page > 0 && <Link href={"?page=" + (page - 1)}>{m.previous}　</Link>}
        {pets.length === 10 && (
          <Link href={"?page=" + (page + 1)}>{m.next} →</Link>
        )}
      </nav>
    </section>
  );
}

export const generateMetadata = pageTitle("收容所後台", "Shelter dashboard");
