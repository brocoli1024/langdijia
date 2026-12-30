import { recordLabel } from "@/server/recordLabel";
import { pageTitle } from "@/server/pageTitle";
import { notFound } from "next/navigation";
import Link from "next/link";
import { db } from "@/server/db";
import { requireUser } from "@/server/session";
import { formLocale } from "@/features/forms/locale";
import {
  applicationGroups,
  STRUCTURED_PET_HELPER_KEYS,
  tr,
} from "@/features/forms/fields";
import { open } from "@/server/adoption/private-data";
import {
  allowedTransition,
  transitions,
  canReview,
} from "@/lib/adoption/state";
import {
  credibilityDisclaimer,
  credibilityLabel,
  followUpPromptText,
  qualityReasonText,
} from "@/lib/adoption/quality";
import {
  assessStoredApplication,
  openApplicationPayload,
} from "@/server/adoption/assessment";
import { label } from "@/features/adoption/labels";
import { SubmitButton } from "@/features/shelter/SubmitButton";
import { parseShelterNotice } from "@/features/shelter/notices";
import {
  firstSearchParam,
  type SearchParamValue,
} from "@/lib/pet-search";
import {
  shelterTransitionApplication,
  confirmHandoff,
} from "@/features/adoption/actions";
import { RadarPlot } from "@/features/adoption/Radar";
import "@/features/forms/forms.css";
export default async function Review({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ notice?: SearchParamValue }>;
}) {
  const localize = await recordLabel();
  const u = await requireUser();
  const { id } = await params;
  const q = await searchParams;
  const notice = parseShelterNotice(firstSearchParam(q.notice));
  const a = await db.adoptionApplication.findUnique({
    where: { id },
    include: { pet: true, attachments: true },
  });
  if (!a || a.status === "DRAFT" || !canReview(u, a.pet.shelterId)) notFound();
  const lang = await formLocale();
  const t = (z: string, e: string) => (lang === "en" ? e : z);
  const data = openApplicationPayload(a.answers) ?? {};
  const assessment = assessStoredApplication({
    suitabilityScore: a.suitabilityScore,
    scoreBreakdown: a.scoreBreakdown,
    flags: a.flags,
    answers: a.answers,
    pet: a.pet,
  });
  let reviewerNoteText: string | null = null;
  if (a.reviewerNote) {
    try {
      reviewerNoteText = open<string>(a.reviewerNote);
    } catch {
      reviewerNoteText = null;
    }
  }
  return (
    <div className="flow-wrap">
      <Link href="/shelter/applications">
        {t("返回申請清單", "All applications")}
      </Link>
      <h1>
        {localize(a.pet.name)} · {label(a.status, lang)}
      </h1>
      {notice && (
        <p
          role={notice.tone}
          className={`flow-notice${notice.tone === "alert" ? " flow-warning" : ""}`}
        >
          {lang === "en" ? notice.en : notice.zh}
        </p>
      )}
      <section className="flow-panel">
        <h2>
          {t("綜合評分", "Composite score")} · {assessment.total}/100
        </h2>
        <ul>
          <li>
            {t("客觀照護條件", "Objective care conditions")}：
            {assessment.objectiveScore !== null
              ? `${assessment.objectiveScore}/100`
              : t("無法評估", "Unavailable")}
          </li>
          <li>
            {t("回答品質", "Response quality")}：
            {assessment.qualityScore !== null
              ? `${assessment.qualityScore}/100`
              : t("無法評估", "Unavailable")}
          </li>
          <li>
            {t("綜合評分", "Composite score")}：{assessment.total}/100
          </li>
          <li>
            {t("可信度", "Credibility")}：
            {credibilityLabel(assessment.credibility.level, lang)}
          </li>
        </ul>
        <p>
          {t(
            "總分採「條件分 × 70% ＋ 品質分 × 30%」四捨五入，再套用安全上限（若有）。雷達圖與條件分項僅反映客觀照護條件原始分。",
            "Composite score is rounded(70% conditions + 30% quality), then capped by any safety limit. The radar chart reflects unscaled objective conditions only.",
          )}
        </p>
        {assessment.capped && (
          <p className="flow-warning">
            {t(
              `因需人工確認之安全限制或風險條件，總分已套用安全上限（${assessment.cap ?? 0} 分）。`,
              `Composite score is capped at ${assessment.cap ?? 0} due to safety or risk flags requiring human review.`,
            )}
          </p>
        )}
        <p>
          {t(
            "分數供人員參考，請綜合申請內容決定後續安排。",
            "Use the score alongside the application to make a human decision.",
          )}
        </p>
        <p>
          {assessment.advice === "approve"
            ? t("規則建議：可考慮核准", "Rule guidance · consider approval")
            : assessment.advice === "visit"
              ? t(
                  "規則建議：補件或視訊家訪",
                  "Rule guidance · request information or a video visit",
                )
              : t(
                  "規則建議：先面談",
                  "Rule guidance · discuss in an interview",
                )}
        </p>
        <p>
          <strong>
            {t(
              "客觀照護條件分項（滿分 100）",
              "Objective care dimensions (out of 100)",
            )}
          </strong>
        </p>
        <RadarPlot values={assessment.breakdown} lang={lang} />
        {assessment.hard.map((k) => (
          <p className="flow-warning" key={k}>
            {t("需人工確認", "Review required")} · {label(k, lang)}
          </p>
        ))}
        {assessment.soft.map((k) => (
          <p key={k}>
            {t("可進一步討論", "Discuss")} · {label(k, lang)}
          </p>
        ))}
      </section>
      <section className="flow-panel">
        <h2>
          {t("回答品質與可信度檢核", "Response quality & credibility check")} ·{" "}
          {assessment.qualityScore !== null
            ? `${assessment.qualityScore}/100 · `
            : `${t("無法評估", "Unavailable")} · `}
          {credibilityLabel(assessment.credibility.level, lang)}
        </h2>
        <p>{credibilityDisclaimer(lang)}</p>
        {assessment.credibility.qualityBreakdown && (
          <ul>
            <li>
              {t("完整度", "Completeness")}：
              {assessment.credibility.qualityBreakdown.completeness}/25
            </li>
            <li>
              {t("一致性", "Consistency")}：
              {assessment.credibility.qualityBreakdown.consistency}/30
            </li>
            <li>
              {t("具體度", "Specificity")}：
              {assessment.credibility.qualityBreakdown.specificity}/20
            </li>
            <li>
              {t("合理性", "Reasonableness")}：
              {assessment.credibility.qualityBreakdown.reasonableness}/25
            </li>
          </ul>
        )}
        {assessment.credibility.deductions.length > 0 && (
          <>
            <p className="flow-warning">
              <strong>{t("具體扣分依據", "Specific deductions")}</strong>
            </p>
            <ul>
              {assessment.credibility.deductions.map((d, i) => (
                <li key={`${d.dimension}-${d.reasonCode}-${i}`}>
                  {label(d.dimension, lang)} -{d.points} ·{" "}
                  {qualityReasonText(d.reasonCode, lang)}
                </li>
              ))}
            </ul>
          </>
        )}
        {assessment.credibility.reasons.length > 0 && (
          <>
            <p className="flow-warning">
              <strong>{t("檢核原因", "Findings")}</strong>
            </p>
            <ul>
              {assessment.credibility.reasons.map((code) => (
                <li key={code}>{qualityReasonText(code, lang)}</li>
              ))}
            </ul>
          </>
        )}
        {assessment.credibility.prompts.length > 0 && (
          <>
            <p>
              <strong>
                {t("建議補件與確認項目", "Suggested follow-up and verification")}
              </strong>
            </p>
            <ul>
              {assessment.credibility.prompts.map((code) => (
                <li key={code}>{followUpPromptText(code, lang)}</li>
              ))}
            </ul>
          </>
        )}
      </section>
      <section className="flow-panel">
        <h2>{t("申請內容", "Application details")}</h2>
        {!data.answers && (
          <p className="flow-warning">
            {t(
              "此案件目前無法讀取原始申請作答內容，請聯繫申請人核對。",
              "Readable application answers are unavailable for this record.",
            )}
          </p>
        )}
        {applicationGroups.map((g) => (
          <details key={g.title[0]}>
            <summary>{tr(g.title, lang)}</summary>
            <dl className="flow-summary">
              {g.fields
                .filter((f) => !STRUCTURED_PET_HELPER_KEYS.has(f.key))
                .map((f) => {
                const v = data.answers?.[f.key];
                return (
                  <div key={f.key}>
                    <dt>{tr(f.label, lang)}</dt>
                    <dd>
                      {v !== undefined && v !== "" && f.values?.[Number(v)]
                        ? tr(f.values[Number(v)], lang)
                        : f.input === "checkbox"
                          ? v === "1"
                            ? t("是", "Yes")
                            : t("否", "No")
                          : v || "—"}
                    </dd>
                  </div>
                );
              })}
            </dl>
          </details>
        ))}
        {a.attachments.map((f, i) => (
          <p key={f.id}>
            <a href={"/api/adoption/attachments/" + f.id}>
              {t("查看附件", "View attachment")} {i + 1}
            </a>
          </p>
        ))}
        {data.supplement && (
          <p>
            {t("補充資料", "Additional information")} · {data.supplement}
          </p>
        )}
        {reviewerNoteText && (
          <p>
            {t("審核備註", "Reviewer note")} · {reviewerNoteText}
          </p>
        )}
      </section>
      {transitions[a.status]
        ?.filter((to) => allowedTransition(a.status, to, "staff"))
        .map((to) => (
          <form
            key={to}
            className="flow-panel"
            action={shelterTransitionApplication}
          >
            <input type="hidden" name="id" value={id} />
            <input type="hidden" name="to" value={to} />
            <input type="hidden" name="expectedStatus" value={a.status} />
            <input
              type="hidden"
              name="expectedUpdatedAt"
              value={a.updatedAt.toISOString()}
            />
            <input type="hidden" name="returnTo" value="detail" />
            <h2>{label(to, lang)}</h2>
            {to === "REJECTED" && (
              <label>
                {t("原因類別", "Reason category")}
                <select name="reason" required>
                  <option value="">{t("請選擇", "Select")}</option>
                  {["CARE", "ENVIRONMENT", "OTHER"].map((k) => (
                    <option key={k} value={k}>
                      {label(k, lang)}
                    </option>
                  ))}
                </select>
              </label>
            )}
            <label>
              {t("說明與備註", "Message or notes")}
              <textarea
                maxLength={1500}
                required={["NEED_INFO", "REJECTED"].includes(to)}
                name="note"
              />
            </label>
            <SubmitButton
              label={label(to, lang)}
              pendingLabel={t("處理中…", "Processing…")}
            />
          </form>
        ))}
      {a.status === "APPROVED" && a.pet.status === "PENDING" && (
        <form action={confirmHandoff}>
          <input type="hidden" name="id" value={a.id} />
          <button>{t("確認完成交接", "Confirm handoff")}</button>
        </form>
      )}
    </div>
  );
}

export const generateMetadata = pageTitle("申請詳情", "Application details");
