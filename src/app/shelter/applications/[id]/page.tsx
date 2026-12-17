import { recordLabel } from "@/server/recordLabel";
import { pageTitle } from "@/server/pageTitle";
import { notFound } from "next/navigation";
import Link from "next/link";
import { db } from "@/server/db";
import { requireUser } from "@/server/session";
import { formLocale } from "@/features/forms/locale";
import { applicationGroups, tr, type Answers } from "@/features/forms/fields";
import { open } from "@/server/adoption/private-data";
import {
  allowedTransition,
  transitions,
  canReview,
} from "@/lib/adoption/state";
import { calibrateStoredScore } from "@/lib/adoption/scoring";
import { label } from "@/features/adoption/labels";
import {
  transitionApplication,
  confirmHandoff,
} from "@/features/adoption/actions";
import { RadarPlot } from "@/features/adoption/Radar";
import "@/features/forms/forms.css";
export default async function Review({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const localize = await recordLabel();
  const u = await requireUser();
  const { id } = await params;
  const a = await db.adoptionApplication.findUnique({
    where: { id },
    include: { pet: true, attachments: true },
  });
  if (!a || a.status === "DRAFT" || !canReview(u, a.pet.shelterId)) notFound();
  const lang = await formLocale();
  const t = (z: string, e: string) => (lang === "en" ? e : z);
  const data = open<{ answers?: Answers; supplement?: string }>(a.answers);
  const assessment = calibrateStoredScore({
    suitabilityScore: a.suitabilityScore,
    scoreBreakdown: a.scoreBreakdown,
    flags: a.flags,
  });
  return (
    <div className="flow-wrap">
      <Link href="/shelter/applications">
        {t("返回申請清單", "All applications")}
      </Link>
      <h1>
        {localize(a.pet.name)} · {label(a.status, lang)}
      </h1>
      <section className="flow-panel">
        <h2>
          {t("照護適配評估", "Care fit assessment")} · {assessment.total}/100
        </h2>
        {assessment.capped && (
          <p className="flow-warning">
            {t(
              "因含需人工確認項目，分數已依規則限制上限。",
              "Score capped due to items requiring manual review.",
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
        <h2>{t("申請內容", "Application details")}</h2>
        {applicationGroups.map((g) => (
          <details key={g.title[0]}>
            <summary>{tr(g.title, lang)}</summary>
            <dl className="flow-summary">
              {g.fields.map((f) => {
                const v = data.answers?.[f.key];
                return (
                  <div key={f.key}>
                    <dt>{tr(f.label, lang)}</dt>
                    <dd>
                      {v !== undefined && f.values?.[Number(v)]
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
        {a.reviewerNote && (
          <p>
            {t("審核備註", "Reviewer note")} · {open<string>(a.reviewerNote)}
          </p>
        )}
      </section>
      {transitions[a.status]
        ?.filter((to) => allowedTransition(a.status, to, "staff"))
        .map((to) => (
          <form key={to} className="flow-panel" action={transitionApplication}>
            <input type="hidden" name="id" value={id} />
            <input type="hidden" name="to" value={to} />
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
            <button>{label(to, lang)}</button>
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
