import { pageTitle } from "@/server/pageTitle";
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
    <div className="flow-wrap">
      <h1>{lang === "en" ? "Lifestyle matching" : "生活習慣配對"}</h1>
      <p>
        {lang === "en"
          ? "Answer the five required questions so we can match a pet to your routine and home. The other questions are optional."
          : "請回答五題標示「必填」的問題，讓我們依你的作息、空間與照護條件配對。其他題目可依意願填寫。"}
      </p>
      <Wizard lang={lang} initial={prev ? JSON.parse(prev.answers) : {}} />
    </div>
  );
}

export const generateMetadata = pageTitle("生活配對", "Lifestyle match");
