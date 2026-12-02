import { pageTitle } from "@/server/pageTitle";
import { cookies } from "next/headers";
import { db } from "@/server/db";
import { swipeText } from "@/features/swipe/messages";
import Deck from "@/features/swipe/Deck";
import "@/features/swipe/discovery.css";
export default async function Page() {
  const english = (await cookies()).get("NEXT_LOCALE")?.value === "en";
  const t = swipeText(english);
  const cities = await db.shelter.findMany({
    distinct: ["city"],
    select: { city: true },
  });
  return (
    <section className="discovery-shell">
      <h1>{t.heading}</h1>
      <Deck t={t} cities={cities.map((s) => s.city)} />
    </section>
  );
}

export const generateMetadata = pageTitle("認識毛孩", "Discover pets");
