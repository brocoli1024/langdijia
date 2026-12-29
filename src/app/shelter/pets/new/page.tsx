import { ProviderSelect } from "@/features/shelter/ProviderSelect";
import { recordLabel } from "@/server/recordLabel";
import { db } from "@/server/db";
import { pageTitle } from "@/server/pageTitle";
import Link from "next/link";
import { staff } from "@/server/staff";
import { shelterLabels } from "@/features/shelter/labels";
import {
  colors,
  sizes,
  patterns,
  lengths,
  species,
  health,
  traits,
} from "@/features/shelter/create-pet";
import { createPet } from "../../actions";
export default async function NewPet({
  searchParams,
}: {
  searchParams: Promise<{ error?: string }>;
}) {
  const u = await staff();
  const localize = await recordLabel();
  const shelter = await db.shelter.findUnique({
    where: { id: u.shelterId },
    select: { name: true },
  });
  const { m, locale } = await shelterLabels();
  const { error } = await searchParams;
  return (
    <section className="pm-panel">
      <Link href="/shelter">{m.home}</Link>
      <h1>{m.create}</h1>
      {shelter && (
        <p role="status">
          {locale === "en" ? "Locked shelter: " : "所屬機構（已鎖定）："}
          <strong>{localize(shelter.name)}</strong>
        </p>
      )}
      <p>{m.intro}</p>
      {error && <p role="alert">{m.failed}</p>}
      <form action={createPet}>
        <ProviderSelect english={locale === "en"} />
        {(["name", "breed", "breedGroup"] as const).map((k) => (
          <label key={k}>
            {m[k]}
            <input name={k} maxLength={60} required />
          </label>
        ))}
        {(
          [
            ["species", species],
            ["size", sizes],
            ["coat", colors],
            ["pattern", patterns],
            ["length", lengths],
          ] as const
        ).map(([key, options]) => (
          <label key={key}>
            {m[key]}
            <select
              name={
                key === "pattern"
                  ? "coatPattern"
                  : key === "length"
                    ? "coatLength"
                    : key
              }
              required
            >
              {options.map((v) => (
                <option key={v} value={v}>
                  {m[v]}
                </option>
              ))}
            </select>
          </label>
        ))}
        <label>
          {m.sex}
          <select name="sex">
            {(["U", "F", "M"] as const).map((v) => (
              <option key={v} value={v}>
                {m[v === "M" ? "Msex" : v]}
              </option>
            ))}
          </select>
        </label>
        <label>
          {m.age}
          <input type="number" name="ageMonths" min={0} max={480} required />
        </label>
        <fieldset>
          <legend>{m.traits}</legend>
          {traits.map((k) => (
            <label key={k}>
              {m[k]}
              <select name={k} defaultValue="3">
                {[1, 2, 3, 4, 5].map((v) => (
                  <option key={v}>{v}</option>
                ))}
              </select>
            </label>
          ))}
        </fieldset>
        <fieldset>
          <legend>{m.health}</legend>
          <label>
            <input type="checkbox" name="childFit" />
            {locale === "en"
              ? "Assessed as suitable with young children"
              : "已評估適合與幼兒相處"}
          </label>
          <label>
            <input type="checkbox" name="petFit" />
            {locale === "en"
              ? "Assessed as suitable with other pets"
              : "已評估適合與其他寵物相處"}
          </label>
          {health.map((k) => (
            <label key={k}>
              <input type="checkbox" name={k} />
              {m[k]}
            </label>
          ))}
        </fieldset>
        <label>
          {m.description}
          <textarea name="description" maxLength={1600} required />
        </label>
        <label>
          {m.fundGoal}
          <input
            type="number"
            min={1}
            max={10000000}
            name="fundGoal"
            defaultValue={10000}
            required
          />
        </label>
        <button>{m.create}</button>
      </form>
    </section>
  );
}

export const generateMetadata = pageTitle("新增毛孩", "Add pet");
