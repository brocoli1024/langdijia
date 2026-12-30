import { recordLabel } from "@/server/recordLabel";
import { pageTitle } from "@/server/pageTitle";
import Link from "next/link";
import { notFound } from "next/navigation";
import { db } from "@/server/db";
import { requireUser } from "@/server/session";
import { formLocale } from "@/features/forms/locale";
import { applicationGroups, tr, type Answers } from "@/features/forms/fields";
import { label } from "@/features/adoption/labels";
import {
  credibilityShortDisclaimer,
  credibilityShortLabel,
  qualityReasonText,
} from "@/lib/adoption/quality";
import {
  assessStoredApplication,
  openApplicationPayload,
} from "@/server/adoption/assessment";
import { allowedTransition, transitions } from "@/lib/adoption/state";
import { SubmitButton } from "@/features/shelter/SubmitButton";
import { parseShelterNotice } from "@/features/shelter/notices";
import { shelterTransitionApplication } from "@/features/adoption/actions";
import {
  firstSearchParam,
  matchesPetName,
  normalizePetQuery,
  type SearchParamValue,
} from "@/lib/pet-search";
import "@/features/forms/forms.css";
import styles from "../shelter.module.css";

const QUEUE_FILTERS = [
  "TO_REVIEW",
  "HANDOFF_PENDING",
  "COMPLETED",
] as const;

export default async function Applications({
  searchParams,
}: {
  searchParams: Promise<Record<string, SearchParamValue>>;
}) {
  const localize = await recordLabel();
  const u = await requireUser();
  if (!u.shelterId || u.role !== "SHELTER_STAFF") notFound();
  const lang = await formLocale();
  const en = lang === "en";
  const t = (z: string, e: string) => (en ? e : z);
  const q = await searchParams;
  const notice = parseShelterNotice(firstSearchParam(q.notice));
  const petQuery = normalizePetQuery(q.pet);
  const statusParam = firstSearchParam(q.status);
  const minParam = firstSearchParam(q.min);
  const sortParam = firstSearchParam(q.sort);
  const minScore = Math.max(0, Math.min(100, Number(minParam) || 0));
  const shelter = await db.shelter.findUnique({
    where: { id: u.shelterId },
    select: { name: true },
  });

  const whereStatus =
    statusParam === "TO_REVIEW"
      ? { status: { in: ["SUBMITTED", "IN_REVIEW"] } }
      : statusParam === "HANDOFF_PENDING"
        ? { status: "APPROVED", pet: { shelterId: u.shelterId, status: "PENDING" } }
        : statusParam === "COMPLETED"
          ? { status: "APPROVED", pet: { shelterId: u.shelterId, status: "ADOPTED" } }
          : statusParam &&
              statusParam !== "DRAFT" &&
              Object.keys(transitions).includes(statusParam)
            ? { status: statusParam }
            : { status: { not: "DRAFT" } };

  const allRows = await db.adoptionApplication.findMany({
    where: {
      pet: { shelterId: u.shelterId },
      ...whereStatus,
    },
    select: {
      id: true,
      status: true,
      suitabilityScore: true,
      scoreBreakdown: true,
      flags: true,
      answers: true,
      submittedAt: true,
      updatedAt: true,
      user: { select: { name: true } },
      pet: {
        select: {
          name: true,
          status: true,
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

  const previewKeys = new Set([
    "home",
    "alone",
    "rental",
    "permission",
    "community",
    "budget",
    "reserve",
    "pets",
    "future",
    "travel",
    "scenarioVet20k",
    "scenarioMoveBan",
    "scenarioBehavior",
    "scenarioLongAway",
    "scenarioFamilyOppose",
    "scenarioPetConflict",
    "scenarioSeniorCare",
  ]);
  const previewFields = applicationGroups
    .flatMap((g) => g.fields)
    .filter((f) => previewKeys.has(f.key));

  const assessedRows = allRows
    .map((a) => {
      const payload = openApplicationPayload(a.answers);
      const answers: Answers = payload?.answers ?? {};
      const applicantName =
        answers.name?.trim() ||
        a.user?.name ||
        t("未提供姓名", "Unnamed applicant");
      return {
        id: a.id,
        status: a.status,
        submittedAt: a.submittedAt,
        updatedAt: a.updatedAt,
        pet: a.pet,
        applicantName,
        answers,
        assessment: assessStoredApplication({
          suitabilityScore: a.suitabilityScore,
          scoreBreakdown: a.scoreBreakdown,
          flags: a.flags,
          answers: a.answers,
          pet: a.pet,
        }),
      };
    })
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
        ← {t("返回收容所工作台", "Back to shelter dashboard")}
      </Link>
      <h1>{t("領養申請審核", "Application review")}</h1>
      {notice && (
        <p
          role={notice.tone}
          className={`flow-notice${notice.tone === "alert" ? " flow-warning" : ""}`}
        >
          {en ? notice.en : notice.zh}
        </p>
      )}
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

      <nav
        className={styles.quickNav}
        aria-label={t("快速篩選", "Quick queue filters")}
      >
        <Link href="/shelter/applications">{t("全部", "All")}</Link>
        <Link href="/shelter/applications?status=TO_REVIEW">
          {t("待審", "To review")}
        </Link>
        <Link href="/shelter/applications?status=NEED_INFO">
          {t("待補件", "Needs info")}
        </Link>
        <Link href="/shelter/applications?status=HANDOFF_PENDING">
          {t("待交接", "Pending handoff")}
        </Link>
        <Link href="/shelter/applications?status=COMPLETED">
          {t("已完成", "Completed")}
        </Link>
      </nav>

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
            <option value="TO_REVIEW">
              {t("待審（已送件／審核中）", "To review (Submitted / In review)")}
            </option>
            <option value="HANDOFF_PENDING">
              {t("待交接（已核准待交接）", "Pending handoff")}
            </option>
            <option value="COMPLETED">
              {t("已完成交接", "Completed")}
            </option>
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
          <button type="submit">{t("套用", "Apply filters")}</button>
          {(petQuery ||
            statusParam ||
            QUEUE_FILTERS.includes(statusParam as (typeof QUEUE_FILTERS)[number]) ||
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
        const qb = a.assessment.credibility.qualityBreakdown;
        const canQuickStart =
          a.status === "SUBMITTED" &&
          allowedTransition(a.status, "IN_REVIEW", "staff");
        return (
          <article key={a.id} className={styles.appCard}>
            <div className={styles.appHead}>
              <div>
                <h2 className={styles.appTitle}>
                  <Link href={"/shelter/applications/" + a.id}>
                    {localize(a.pet.name)}
                  </Link>
                </h2>
                <p>
                  {t("申請人：", "Applicant: ")}
                  <strong>{a.applicantName}</strong>
                  {a.submittedAt
                    ? ` · ${a.submittedAt.toISOString().slice(0, 10)}`
                    : ""}
                </p>
              </div>
              <span
                className={`${styles.statusBadge} ${
                  a.status === "SUBMITTED" || a.status === "NEED_INFO"
                    ? styles.statusUrgent
                    : a.status === "APPROVED"
                      ? styles.statusApproved
                      : ""
                }`}
              >
                {label(a.status, lang)}
              </span>
            </div>

            <div className={styles.scoreRow}>
              <span className={styles.scorePill}>
                {t("總分", "Composite")} {a.assessment.total}/100
              </span>
              <span className={styles.scorePill}>
                {t("條件", "Conditions")}{" "}
                {a.assessment.objectiveScore !== null
                  ? `${a.assessment.objectiveScore}/100`
                  : t("無法評估", "N/A")}
              </span>
              <span className={styles.scorePill}>
                {t("品質", "Quality")}{" "}
                {a.assessment.qualityScore !== null
                  ? `${a.assessment.qualityScore}/100`
                  : t("無法評估", "N/A")}
              </span>
              <span>
                {credibilityShortLabel(a.assessment.credibility.level, lang)}
              </span>
              <span>
                {a.assessment.advice === "approve"
                  ? t("建議：可考慮核准", "Guidance: Consider approval")
                  : a.assessment.advice === "visit"
                    ? t("建議：補件或家訪", "Guidance: Info or home visit")
                    : t("建議：先面談", "Guidance: Discuss first")}
              </span>
            </div>

            {a.assessment.capped && (
              <p className="flow-warning">
                {t(
                  `已套用安全上限（${a.assessment.cap ?? 0} 分）；總分採 70% 條件＋30% 品質四捨五入後再套用上限。`,
                  `Safety cap applied (${a.assessment.cap ?? 0}); composite is round(70% conditions + 30% quality), then capped.`,
                )}
              </p>
            )}

            <details className={styles.appDetails}>
              <summary>
                {t(
                  `展開答案與風險明細（${a.assessment.credibility.reasons.length} 項提醒）`,
                  `Expand answers & risk notes (${a.assessment.credibility.reasons.length})`,
                )}
              </summary>
              {qb && (
                <p>
                  {t("品質四維：", "Quality dimensions: ")}
                  {t("完整", "Completeness")} {qb.completeness}/25 ·{" "}
                  {t("一致", "Consistency")} {qb.consistency}/30 ·{" "}
                  {t("具體", "Specificity")} {qb.specificity}/20 ·{" "}
                  {t("合理", "Reasonableness")} {qb.reasonableness}/25
                </p>
              )}
              {a.assessment.credibility.reasons.length > 0 ? (
                <ul className="flow-warning">
                  {a.assessment.credibility.reasons.map((code) => (
                    <li key={code}>{qualityReasonText(code, lang)}</li>
                  ))}
                </ul>
              ) : (
                <p>
                  {t(
                    "無規則風險提醒，請人工檢視回答內容。",
                    "No rule-based risk flags; please still review manually.",
                  )}
                </p>
              )}
              <dl className={styles.appDetailsGrid}>
                {previewFields.map((f) => {
                  const raw = a.answers[f.key];
                  if (raw === undefined || raw === "") return null;
                  const valText = f.values?.[Number(raw)]
                    ? tr(f.values[Number(raw)], lang)
                    : raw;
                  return (
                    <div key={f.key}>
                      <dt>{tr(f.label, lang)}</dt>
                      <dd>{valText}</dd>
                    </div>
                  );
                })}
              </dl>
            </details>

            <div className={styles.appActions}>
              <Link
                href={"/shelter/applications/" + a.id}
                className={styles.primaryInline}
              >
                {t("開啟完整審核", "Open full review")}
              </Link>
              {canQuickStart && (
                <form action={shelterTransitionApplication}>
                  <input type="hidden" name="id" value={a.id} />
                  <input type="hidden" name="to" value="IN_REVIEW" />
                  <input type="hidden" name="expectedStatus" value={a.status} />
                  <input
                    type="hidden"
                    name="expectedUpdatedAt"
                    value={a.updatedAt.toISOString()}
                  />
                  <input type="hidden" name="returnTo" value="list" />
                  <SubmitButton
                    label={t("開始審核", "Start review")}
                    pendingLabel={t("處理中…", "Processing…")}
                  />
                </form>
              )}
            </div>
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
