import { matchFilters } from "@/lib/match-filters";
import {
  mergeInitialLifestyleAnswers,
  parseLifestyleAnswers,
  parseUseSaved,
} from "@/lib/matching/answers";
import { pageTitle } from "@/server/pageTitle";
import { Wizard } from "@/features/forms/Wizard";
import { formLocale } from "@/features/forms/locale";
import { requireUser } from "@/server/session";
import { db } from "@/server/db";
import { readOptions } from "@/server/adoption-options";
import { life } from "@/lib/adoption-options";
import { detectMatchMode } from "@/server/ai/matching";
import Link from "next/link";
export const dynamic = "force-dynamic";
export default async function Match({
  searchParams,
}: {
  searchParams: Promise<{ from?: string }>;
}) {
  const u = await requireUser();
  const lang = await formLocale();
  const en = lang === "en";
  const { from } = await searchParams;
  const fromId = typeof from === "string" && from.trim() ? from.trim() : "";

  const [latestResult, latestProfile, fromResult, o] = await Promise.all([
    db.matchResult.findFirst({
      where: { userId: u.id },
      orderBy: [
        { lifestyleProfile: { version: "desc" } },
        { createdAt: "desc" },
        { id: "desc" },
      ],
      select: {
        id: true,
        results: true,
        lifestyleProfile: {
          select: { id: true, version: true, answers: true },
        },
      },
    }),
    db.lifestyleProfile.findFirst({
      where: { userId: u.id },
      orderBy: [{ version: "desc" }, { id: "desc" }],
      select: { id: true, version: true, answers: true },
    }),
    fromId
      ? db.matchResult.findFirst({
          where: { id: fromId, userId: u.id },
          include: { lifestyleProfile: true },
        })
      : null,
    readOptions(u.id),
  ]);

  const activeLatestResult =
    latestResult &&
    (!latestProfile ||
      latestResult.lifestyleProfile.version >= latestProfile.version)
      ? latestResult
      : null;
  const prev = activeLatestResult
    ? activeLatestResult.lifestyleProfile
    : latestProfile;

  const shared = Object.fromEntries(
    life
      .filter((f) => !["activity", "companionship"].includes(f.key) && o[f.key])
      .map((f) => [f.key, o[f.key]]),
  );
  const fromAnswers = fromResult
    ? parseLifestyleAnswers(fromResult.lifestyleProfile.answers)
    : null;
  const prevAnswers = prev ? parseLifestyleAnswers(prev.answers) : null;
  const initial = mergeInitialLifestyleAnswers(
    shared,
    prevAnswers,
    fromAnswers,
  );
  const useSaved = fromResult
    ? parseUseSaved(fromResult.results)
    : activeLatestResult
      ? parseUseSaved(activeLatestResult.results)
      : true;
  const missingRequested = Boolean(fromId && !fromResult);
  const matchSourceKey = fromResult
    ? `from:${fromResult.id}`
    : `latest:${activeLatestResult?.id ?? "none"}:v${prev?.version ?? 0}`;
  const wizardKey = `${u.id}|${matchSourceKey}|${useSaved ? "1" : "0"}`;

  return (
    <div className="flow-wrap">
      <h1 className="journey-heading">
        {en ? "Smart matching" : "智慧配對"}
      </h1>
      <p>
        {en
          ? "Answer the five required questions so we can match a pet to your routine and home. The other questions are optional. Results are saved automatically when completed."
          : "請回答五題標示「必填」的問題，讓我們依你的作息、空間與照護條件配對。其他題目可依意願填寫，完成後會自動保存答案與結果。"}
      </p>
      {fromResult && (
        <p className="flow-notice" role="status">
          {en
            ? `Prefilled from match version ${fromResult.lifestyleProfile.version}. Saved preferences will not overwrite these answers.`
            : `已回填第 ${fromResult.lifestyleProfile.version} 版配對答案與當時的偏好開關，已儲存偏好不會覆蓋這組答案。`}
        </p>
      )}
      {missingRequested && (
        <p className="flow-notice flow-warning" role="alert">
          {en
            ? "Could not find that match record. Loaded your latest saved answers instead."
            : "找不到指定的配對紀錄，已改為載入你最近一次的答案。"}
        </p>
      )}
      <p>
        <Link href="/filter">
          {en
            ? "Choose your own filters"
            : "想自己挑選？改用條件篩選"}
        </Link>
      </p>
      <Link href="/adoption-preferences">
        {en ? "My adoption preferences" : "我的領養偏好"}
      </Link>
      <Wizard
        key={wizardKey}
        matchMode={detectMatchMode(process.env, u.id)}
        matchOptions={matchFilters(o, en)}
        matchUserId={u.id}
        matchSourceKey={matchSourceKey}
        lang={lang}
        initial={initial}
        initialIgnorePreferences={!useSaved}
      />
    </div>
  );
}

export const generateMetadata = pageTitle("智慧配對", "Lifestyle match");
