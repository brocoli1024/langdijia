import { recordLabel } from "@/server/recordLabel";
import { pageTitle } from "@/server/pageTitle";
import Link from "next/link";
import { notFound } from "next/navigation";
import { db } from "@/server/db";
import { requireUser } from "@/server/session";
import { formLocale } from "@/features/forms/locale";
import { label } from "@/features/adoption/labels";
import {
  credibilityShortDisclaimer,
  credibilityShortLabel,
  qualityReasonText,
} from "@/lib/adoption/quality";
import { assessStoredApplication } from "@/server/adoption/assessment";
import { transitions } from "@/lib/adoption/state";
import {
  firstSearchParam,
  matchesPetName,
  normalizePetQuery,
  type SearchParamValue,
} from "@/lib/pet-search";
import "@/features/forms/forms.css";
export default async function Applications({
  searchParams,
}: {
  searchParams: Promise<Record<string, SearchParamValue>>;
}) {
  const localize = await recordLabel();
  const u = await requireUser();
  if (!u.shelterId || u.role !== "SHELTER_STAFF") notFound();
  const lang = await formLocale();
  const t = (z: string, e: string) => (lang === "en" ? e : z);
  const q = await searchParams;
  const petQuery = normalizePetQuery(q.pet);
  const statusParam = firstSearchParam(q.status);
  const minParam = firstSearchParam(q.min);
  const sortParam = firstSearchParam(q.sort);
  const minScore = Math.max(0, Math.min(100, Number(minParam) || 0));
  const shelter = await db.shelter.findUnique({
    where: { id: u.shelterId },
    select: { name: true },
  });
  const allRows = await db.adoptionApplication.findMany({
    where: {
      pet: { shelterId: u.shelterId },
      status:
        statusParam &&
        statusParam !== "DRAFT" &&
        Object.keys(transitions).includes(statusParam)
          ? statusParam
          : { not: "DRAFT" },
      suitabilityScore: {
        gte: minScore,
      },
    },
    select: {
      id: true,
      status: true,
      suitabilityScore: true,
      scoreBreakdown: true,
      flags: true,
      answers: true,
      submittedAt: true,
      pet: {
        select: {
          name: true,
          size: true,
          energy: true,
          independence: true,
          ageMonths: true,
          specialNeeds: true,
        },
      },
    },
    orderBy: { submittedAt: "desc" },
  });
  const assessedRows = allRows
    .map((a) => ({
      id: a.id,
      status: a.status,
      submittedAt: a.submittedAt,
      pet: a.pet,
      assessment: assessStoredApplication({
        suitabilityScore: a.suitabilityScore,
        scoreBreakdown: a.scoreBreakdown,
        flags: a.flags,
        answers: a.answers,
        pet: a.pet,
      }),
    }))
    .filter((a) => a.assessment.total >= minScore)
    .filter((a) =>
      petQuery ? matchesPetName(a.pet.name, petQuery, localize) : true,
    );
  const rows =
    sortParam === "score"
      ? [...assessedRows].sort(
          (a, b) =>
            b.assessment.total - a.assessment.total ||
            (b.submittedAt?.getTime() ?? 0) - (a.submittedAt?.getTime() ?? 0),
        )
      : assessedRows;
  return (
    <div className="flow-wrap">
      <Link href="/shelter">
        {t("返回收容所工作台", "Back to shelter dashboard")}
      </Link>
      <h1>{t("領養申請審核", "Application review")}</h1>
      {shelter && (
        <p>
          <strong>{localize(shelter.name)}</strong> ·{" "}
          {t(
            "僅顯示本收容所的領養申請。",
            "Showing only this shelter’s applications.",
          )}
        </p>
      )}
      <p>{credibilityShortDisclaimer(lang)}</p>
      <form className="flow-panel flow-fields">
        <label>
          {t("毛孩名字", "Pet name")}
          <input
            type="search"
            name="pet"
            maxLength={60}
            defaultValue={petQuery}
            placeholder={t("輸入毛孩名字搜尋", "Search by pet name")}
          />
        </label>
        <label>
          {t("狀態", "Status")}
          <select name="status" defaultValue={statusParam}>
            <option value="">{t("全部", "All")}</option>
            {Object.keys(transitions)
              .filter((s) => s !== "DRAFT")
              .map((s) => (
                <option key={s} value={s}>
                  {label(s, lang)}
                </option>
              ))}
          </select>
        </label>
        <label>
          {t("最低分數", "Minimum score")}
          <input
            type="number"
            name="min"
            min="0"
            max="100"
            defaultValue={minParam ?? 0}
          />
        </label>
        <label>
          {t("排序", "Sort")}
          <select name="sort" defaultValue={sortParam}>
            <option value="time">{t("最新送件", "Newest")}</option>
            <option value="score">{t("評估分數", "Score")}</option>
          </select>
        </label>
        <div className="flow-actions">
          <button>{t("套用", "Apply filters")}</button>
          {(petQuery ||
            statusParam ||
            Number(minParam) > 0 ||
            sortParam === "score") && (
            <Link href="/shelter/applications">
              {t("清除篩選", "Clear filters")}
            </Link>
          )}
        </div>
      </form>
      {!rows.length && (
        <p>{t("尚無符合的申請。", "No matching applications.")}</p>
      )}
      {rows.map((a) => {
        const firstReason = a.assessment.credibility.reasons[0];
        const extraReasons = Math.max(
          0,
          a.assessment.credibility.reasons.length - 1,
        );
        return (
          <article key={a.id} className="flow-panel">
            <h2>
              <Link href={"/shelter/applications/" + a.id}>
                {localize(a.pet.name)}
              </Link>
            </h2>
            <p>
              {label(a.status, lang)} · {t("綜合評分", "Composite score")}{" "}
              {a.assessment.total}/100 ·{" "}
              {t("客觀照護條件", "Objective care conditions")}{" "}
              {a.assessment.objectiveScore !== null
                ? `${a.assessment.objectiveScore}/100`
                : t("無法評估", "Unavailable")}{" "}
              · {t("回答品質", "Response quality")}{" "}
              {a.assessment.qualityScore !== null
                ? `${a.assessment.qualityScore}/100`
                : t("無法評估", "Unavailable")}{" "}
              · {credibilityShortLabel(a.assessment.credibility.level, lang)} ·{" "}
              {a.assessment.advice === "approve"
                ? t("建議：可考慮核准", "Guidance: Consider approval")
                : a.assessment.advice === "visit"
                  ? t("建議：補件或家訪", "Guidance: Info or home visit")
                  : t("建議：先面談", "Guidance: Discuss first")}
            </p>
            {a.assessment.capped && (
              <p className="flow-warning">
                {t(
                  "綜合評分取客觀照護條件、回答品質與安全上限之最低值。",
                  "Composite score takes the lowest of objective care conditions, response quality, and safety cap.",
                )}
              </p>
            )}
            {firstReason && (
              <p
                className={
                  a.assessment.credibility.level === "low" ||
                  a.assessment.credibility.level === "unavailable"
                    ? "flow-warning"
                    : undefined
                }
              >
                {qualityReasonText(firstReason, lang)}
                {extraReasons > 0
                  ? t(`（另有 ${extraReasons} 項待確認）`, ` (+${extraReasons} more)`)
                  : ""}
              </p>
            )}
          </article>
        );
      })}
    </div>
  );
}

export const generateMetadata = pageTitle(
  "領養申請管理",
  "Adoption applications",
);
