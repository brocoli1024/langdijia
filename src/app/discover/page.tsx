import { pageTitle } from "@/server/pageTitle";
import { cookies } from "next/headers";
import { db } from "@/server/db";
import { swipeText } from "@/features/swipe/messages";
import Deck from "@/features/swipe/Deck";
import "@/features/swipe/discovery.css";
import { currentUser } from "@/server/session";
import { readOptions } from "@/server/adoption-options";
export default async function Page() {
  const english = (await cookies()).get("NEXT_LOCALE")?.value === "en";
  const t = swipeText(english);
  const cities = await db.shelter.findMany({
    distinct: ["city"],
    select: { city: true },
  });
  const o = await readOptions((await currentUser())?.id);
  const initial = {
    species: o.species || "",
    age: o.age || "",
    size: o.size || "",
    sex: o.sex || "",
    city: o.cross ? "" : o.city || "",
  };
  return (
    <section className="discovery-shell">
      <h1 className="journey-heading">{t.heading}</h1>
      <Deck
        key={JSON.stringify(o)}
        initial={initial}
        lockedCity={!!o.city && !o.cross}
        t={t}
        cities={Array.from(
          new Set([...cities.map((s) => s.city), initial.city].filter(Boolean)),
        )}
      />
    </section>
  );
}

export const generateMetadata = pageTitle("認識毛孩", "Discover pets");
