import { db } from "../../server/db";
import { siteLanguage } from "../../components/site-messages";
import { PromoVideo } from "./PromoVideo";
import { readMedia } from "./media";
import en from "../../../messages/promo.en.json";
import zh from "../../../messages/promo.zh-TW.json";
export async function HomeExtras() {
  const [{ m, locale }, media, animals, shelters] = await Promise.all([
    siteLanguage(),
    readMedia(),
    db.pet.count({ where: { isDemo: true } }),
    db.shelter.findMany({ where: { isDemo: true }, select: { city: true } }),
  ]);
  const captions = locale === "en" ? en : zh;
  const stats: [string, number, string][] = [
    [m.statsPet, animals, "隻"],
    [m.statsShelter, shelters.length, "間"],
    [
      m.statsCities,
      new Set(shelters.map((shelter) => shelter.city)).size,
      "座",
    ],
  ];
  return (
    <>
      <section className="container demo-counts" aria-label={captions.stats}>
        <h2>{captions.stats}</h2>
        <dl>
          {stats.map(([label, value, unit]) => (
            <div key={label}>
              <dt>{label}</dt>
              <dd>
                {value.toLocaleString(locale)}
                {locale !== "en" && <small>{unit}</small>}
              </dd>
            </div>
          ))}
        </dl>
      </section>
      <PromoVideo locale={locale} media={media} home />
    </>
  );
}
