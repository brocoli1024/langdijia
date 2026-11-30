import { Wizard } from "@/features/forms/Wizard";
import { formLocale } from "@/features/forms/locale";
import { requireUser } from "@/server/session";
import { db } from "@/server/db";
export default async function Match() {
  const u = await requireUser();
  const lang = await formLocale();
  const prev = await db.lifestyleProfile.findFirst({
    where: { userId: u.id },
    orderBy: { version: "desc" },
  });
  return (
    <main className="flow-wrap">
      <h1>{lang === "en" ? "Lifestyle matching" : "生活習慣配對"}</h1>
      <p>
        {lang === "en"
          ? "Tell us about your days together. Skip any question and revisit your answers."
          : "從作息、空間與照護習慣，找出適合一起生活的毛孩。每一題都可略過。"}
      </p>
      <Wizard lang={lang} initial={prev ? JSON.parse(prev.answers) : {}} />
    </main>
  );
}
