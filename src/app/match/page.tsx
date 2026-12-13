import { matchFilters } from "@/lib/match-filters";
import { pageTitle } from "@/server/pageTitle";
import { Wizard } from "@/features/forms/Wizard";
import { formLocale } from "@/features/forms/locale";
import { requireUser } from "@/server/session";
import { db } from "@/server/db";
import { readOptions } from "@/server/adoption-options";
import { life } from "@/lib/adoption-options";
import Link from "next/link";
export default async function Match() {
  const u = await requireUser();
  const lang = await formLocale();
  const prev = await db.lifestyleProfile.findFirst({
    where: { userId: u.id },
    orderBy: { version: "desc" },
  });
  const o = await readOptions(u.id);
  const shared = Object.fromEntries(
    life
      .filter((f) => !["activity", "companionship"].includes(f.key) && o[f.key])
      .map((f) => [f.key, o[f.key]]),
  );
  return (
    <div className="flow-wrap">
      <h1 className="journey-heading">
        {lang === "en" ? "Smart matching" : "智慧配對"}
      </h1>
      <p>
        {lang === "en"
          ? "Answer the five required questions so we can match a pet to your routine and home. The other questions are optional."
          : "請回答五題標示「必填」的問題，讓我們依你的作息、空間與照護條件配對。其他題目可依意願填寫。"}
      </p>
      <p>
        <Link href="/filter">
          {lang === "en"
            ? "Choose your own filters"
            : "想自己挑選？改用條件篩選"}
        </Link>
      </p>
      <Link href="/adoption-preferences">
        {lang === "en" ? "My adoption preferences" : "我的領養偏好"}
      </Link>
      <Wizard
        matchOptions={matchFilters(o, lang === "en")}
        lang={lang}
        initial={{ ...(prev ? JSON.parse(prev.answers) : {}), ...shared }}
      />
    </div>
  );
}

export const generateMetadata = pageTitle("智慧配對", "Lifestyle match");
