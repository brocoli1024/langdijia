import { recordLabel } from "@/server/recordLabel";
import { pageTitle } from "@/server/pageTitle";
import { preferenceWindows } from "@/server/personalization";
import { cookies } from "next/headers";
import { requireUser } from "@/server/session";
import { db } from "@/server/db";
import { swipeText } from "@/features/swipe/messages";
import Link from "next/link";
import Analysis from "@/features/swipe/Analysis";
import "@/features/swipe/discovery.css";
export default async function Preferences() {
  const localize = await recordLabel();
  const user = await requireUser(),
    p = await db.preferenceProfile.findUnique({ where: { userId: user.id } }),
    t = swipeText((await cookies()).get("NEXT_LOCALE")?.value === "en");
  const windows = await preferenceWindows(user.id);
  const history = await db.swipeEvent.findMany({
    where: {
      userId: user.id,
      undo: null,
      ...(windows.some((w) => !w.gte && !w.lt)
        ? {}
        : { OR: windows.map((createdAt) => ({ createdAt })) }),
      action: { in: ["LIKE", "SUPERLIKE"] },
      ...(p?.resetAt ? { createdAt: { gte: p.resetAt } } : {}),
    },
    select: {
      pet: {
        select: {
          size: true,
          ageMonths: true,
          energy: true,
          coatColors: true,
          breed: true,
        },
      },
    },
  });
  const colors: Record<string, number> = {},
    breeds: Record<string, number> = {};
  let size = 0,
    knownAges = 0,
    age = 0,
    energy = 0;
  for (const { pet } of history) {
    for (const k of JSON.parse(pet.coatColors) as string[])
      colors[k] = (colors[k] ?? 0) + 1;
    breeds[pet.breed] = (breeds[pet.breed] ?? 0) + 1;
    size += { S: 1, M: 3, L: 5 }[pet.size] ?? 3;
    if (pet.ageMonths >= 0) {
      knownAges++;
      age += Math.min(5, pet.ageMonths / 24);
    }
    energy += pet.energy;
  }
  const array = (obj: Record<string, number>) =>
    Object.entries(obj)
      .sort((a, b) => b[1] - a[1])
      .map(([name, value]) => ({ name: localize(name), value }));
  return (
    <section className="discovery-shell prefs">
      <h1>{t.prefs}</h1>
      <p>
        {t.history} <strong>{p?.swipeCount ?? 0}</strong> {t.unit}
      </p>
      <Link href="/adoption-preferences">{t.optionsTitle}</Link>
      <Analysis
        t={t}
        enabled={p?.personalizationEnabled ?? true}
        colors={array(colors)}
        breeds={array(breeds).slice(0, 5)}
        traits={[
          { name: t.size, value: size },
          { name: t.age, value: age },
          {
            name: t.traits.includes("活力") ? "活力" : "Energy",
            value: energy,
          },
        ].map((v) => ({
          ...v,
          value: Number(
            (
              v.value /
              Math.max(1, v.name === t.age ? knownAges : history.length)
            ).toFixed(1),
          ),
        }))}
      />
    </section>
  );
}

export const generateMetadata = pageTitle("我的偏好", "Preferences");
