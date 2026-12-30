import { label } from "@/features/adoption/labels";
import { PhotoFigure } from "@/features/photos/PhotoGallery";
import Link from "next/link";
import { currentUser } from "@/server/session";
import { db } from "@/server/db";
import { basicFor } from "@/server/member-basic";
import { formLocale } from "@/features/forms/locale";
import { open } from "@/server/adoption/private-data";
import { applicationGroups, tr, type Answers } from "@/features/forms/fields";
import {
  assessStoredApplication,
  openApplicationPayload,
} from "@/server/adoption/assessment";
import {
  credibilityShortLabel,
  qualityReasonText,
} from "@/lib/adoption/quality";
import {
  allowedTransition,
  transitions,
} from "@/lib/adoption/state";
import { transitionApplication } from "@/features/adoption/actions";
import { rehomeIdentityLabel, type Data } from "@/lib/rehoming";
import {
  firstSearchParam,
  type SearchParamValue,
} from "@/lib/pet-search";
import { withdraw } from "./actions";
import Request from "./Request";
import { FollowupStatusList } from "./FollowupStatusList";
import "./flow.css";

function ShelterListingEntry({ en }: { en: boolean }) {
  const t = (z: string, e: string) => (en ? e : z);
  return (
    <aside
      className="rehome-shelter-entry"
      aria-label={t("收容所送養獨立入口", "Shelter listing entry")}
    >
      <div>
        <h2>{t("收容所送養", "Shelter listing")}</h2>
        <p>
          {t(
            "收容所人員專用入口：登入驗權後會鎖定所屬機構直接新增毛孩。此入口獨立於個人會員的三種送養人身分（愛爸愛媽／協會／一般民眾），不影響志工或捐款隔離。",
            "Dedicated entry for shelter staff: after sign-in, listings are locked to your assigned shelter. Separate from the three member identities (rescuer, association, general public).",
          )}
        </p>
      </div>
      <Link href="/shelter/pets/new" className="rehome-shelter-cta">
        {t("前往收容所送養 →", "Go to shelter listing →")}
      </Link>
    </aside>
  );
}

export default async function Rehome({
  searchParams,
}: {
  searchParams: Promise<{
    appStatus?: SearchParamValue;
    minScore?: SearchParamValue;
  }>;
}) {
  const u = await currentUser(),
    en = (await formLocale()) === "en",
    lang = en ? "en" : "zh-TW",
    t = (z: string, e: string) => (en ? e : z);
  const title = <h1>{t("我要送養", "Rehome a pet")}</h1>;
  if (u?.role === "ADOPTER" && process.env.RENDER === "true" && u.isDemo)
    return (
      <section className="placement">
        {title}
        <p>
          {t(
            "共用示範帳號無法送養，請登出後註冊個人帳號。",
            "Sign out of the shared demo and register a personal account to rehome a pet.",
          )}
        </p>
        <Link href="/me">{t("我的帳號", "My account")}</Link>
        <ShelterListingEntry en={en} />
      </section>
    );
  if (!u || u.role !== "ADOPTER")
    return (
      <section className="placement">
        {title}
        <p>
          {t(
            "一般會員可提出送養申請（愛爸愛媽／協會／一般民眾），管理員核准後才會公開刊登。",
            "Members can submit a listing under three identities (independent rescuer, association, or general public) for review before publication.",
          )}
        </p>
        <Link
          href={
            u?.role === "ADMIN"
              ? "/admin/rehoming"
              : u?.role === "SHELTER_STAFF"
                ? "/shelter"
                : "/auth/login?next=/rehome"
          }
        >
          {u
            ? t("前往管理後台", "Open dashboard")
            : t("登入或註冊後提出申請", "Sign in or register to apply")}
        </Link>
        <ShelterListingEntry en={en} />
      </section>
    );

  const q = await searchParams;
  const appStatus = firstSearchParam(q.appStatus);
  const minScoreRaw = firstSearchParam(q.minScore);
  const minScore = Math.max(0, Math.min(100, Number(minScoreRaw) || 0));

  const basic = await basicFor(u.id),
    rows = await db.rehome.findMany({
      where: { ownerId: u.id },
      include: {
        pet: {
          select: {
            status: true,
            size: true,
            energy: true,
            independence: true,
            ageMonths: true,
            specialNeeds: true,
            applications: {
              where: { status: { not: "DRAFT" } },
              orderBy: { updatedAt: "desc" },
              select: {
                id: true,
                userId: true,
                status: true,
                updatedAt: true,
                suitabilityScore: true,
                scoreBreakdown: true,
                flags: true,
                answers: true,
                submittedAt: true,
                user: { select: { name: true } },
                followups: {
                  select: {
                    id: true,
                    sequence: true,
                    dueAt: true,
                    submittedAt: true,
                    wellbeing: true,
                    acknowledgedAt: true,
                  },
                  orderBy: { sequence: "asc" },
                },
                photos: {
                  where: { visibility: "REHOMER", deletedAt: null },
                  orderBy: [{ takenAt: "desc" }, { createdAt: "desc" }],
                  select: { id: true, caption: true, takenAt: true },
                },
              },
            },
          },
        },
      },
      orderBy: { createdAt: "desc" },
    });
  const labels: Data = {
    PENDING: t("待審核", "Pending review"),
    PUBLISHED: t("已刊登", "Published"),
    REJECTED: t("已退回", "Returned"),
    WITHDRAWN: t("已撤回", "Withdrawn"),
  };
  const answerPreviewKeys = [
    "motivation",
    "behavior",
    "routine",
    "changes",
    "ill",
    "adjust",
    "cost",
    "backup",
    "future",
    "travel",
    "scenarioVet20k",
    "scenarioMoveBan",
    "scenarioBehavior",
    "scenarioLongAway",
    "scenarioFamilyOppose",
    "scenarioPetConflict",
    "scenarioSeniorCare",
  ];
  const answerPreviewFields = applicationGroups
    .flatMap((g) => g.fields)
    .filter((f) => answerPreviewKeys.includes(f.key));

  return (
    <section className="placement">
      {title}
      <p>
        {t(
          "提交資料後由平台審核。核准刊登後，你可以在這裡查看領養問答、安排見面並確認交接。",
          "The platform reviews each listing. Once published, review applications, arrange meetings and confirm handoff here.",
        )}
      </p>
      <Link href="#new">{t("新增送養申請", "New request")} ↓</Link>
      <ShelterListingEntry en={en} />
      <h2>{t("我的送養案件", "My requests")}</h2>
      {rows.some((r) => (r.pet?.applications.length ?? 0) > 0) && (
        <form method="get" className="rehome-app-filter">
          <label>
            {t("領養申請狀態", "Application status")}
            <select name="appStatus" defaultValue={appStatus}>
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
              name="minScore"
              min="0"
              max="100"
              defaultValue={minScoreRaw ?? "0"}
            />
          </label>
          <div className="rehome-filter-actions">
            <button type="submit">{t("篩選", "Filter")}</button>
            {(appStatus || minScore > 0) && (
              <Link href="/rehome">{t("清除篩選", "Clear")}</Link>
            )}
          </div>
        </form>
      )}
      {!rows.length && <p>{t("目前沒有送養案件。", "No requests yet.")}</p>}
      {rows.map((r) => {
        const data = open<Data>(r.encrypted);
        const handedOff =
          r.status === "PUBLISHED" && r.pet?.status === "ADOPTED";
        const handedOffApp = handedOff
          ? r.pet?.applications.find(
              (a) => a.status === "APPROVED" && a.userId !== u.id,
            )
          : undefined;
        const sharedPhotos = handedOffApp?.photos ?? [];
        const visibleApps = (r.pet?.applications ?? [])
          .filter((a) => a.userId !== u.id)
          .map((a) => {
            const active =
              !["REJECTED", "WITHDRAWN"].includes(a.status) &&
              r.pet?.status !== "ADOPTED";
            const assessment = r.pet
              ? assessStoredApplication({
                  suitabilityScore: a.suitabilityScore,
                  scoreBreakdown: a.scoreBreakdown,
                  flags: a.flags,
                  answers: a.answers,
                  pet: r.pet,
                })
              : null;
            const payload = active
              ? openApplicationPayload(a.answers)
              : null;
            const answers: Answers = payload?.answers ?? {};
            const applicantName = active
              ? answers.name?.trim() ||
                a.user?.name ||
                t("申請人", "Applicant")
              : t("已結案申請", "Closed application");
            return { app: a, active, assessment, answers, applicantName };
          })
          .filter((item) =>
            appStatus ? item.app.status === appStatus : true,
          )
          .filter((item) =>
            minScore > 0 ? (item.assessment?.total ?? 0) >= minScore : true,
          );

        return (
          <article key={r.id}>
            <h3>
              {data.name} ·{" "}
              {r.pet?.status === "ADOPTED"
                ? t("已完成交接", "Rehomed")
                : labels[r.status]}
            </h3>
            <p className="rehome-identity-meta">
              {t("送養人身分：", "Sender identity: ")}
              <strong>{rehomeIdentityLabel(data, en)}</strong>
            </p>
            <p>{r.note}</p>
            {r.petId && r.status === "PUBLISHED" && (
              <Link href={"/pets/" + r.petId}>
                {t("查看刊登", "View listing")}
              </Link>
            )}
            {visibleApps.length > 0 && (
              <div className="rehome-apps-list">
                {visibleApps.map(
                  ({ app: a, active, assessment, answers, applicantName }) => (
                    <div key={a.id} className="rehome-app-card">
                      <div className="rehome-app-head">
                        <strong>
                          <Link href={"/rehome/applications/" + a.id}>
                            {data.name} · {applicantName}
                          </Link>
                        </strong>
                        <span className="rehome-app-badge">
                          {label(a.status, lang)}
                        </span>
                      </div>
                      {assessment && (
                        <p className="rehome-app-scores">
                          {t("總分", "Total")} {assessment.total}/100 ·{" "}
                          {t("條件", "Conditions")}{" "}
                          {assessment.objectiveScore !== null
                            ? `${assessment.objectiveScore}/100`
                            : t("無", "N/A")}{" "}
                          · {t("品質", "Quality")}{" "}
                          {assessment.qualityScore !== null
                            ? `${assessment.qualityScore}/100`
                            : t("無", "N/A")}{" "}
                          · {credibilityShortLabel(assessment.credibility.level, lang)}
                        </p>
                      )}
                      {active && assessment && (
                        <details className="rehome-app-details">
                          <summary>
                            {t(
                              "展開答案與風險提醒",
                              "Expand answers & risk notes",
                            )}
                          </summary>
                          {assessment.credibility.reasons.length > 0 ? (
                            <ul className="rehome-risk-list">
                              {assessment.credibility.reasons.map((code) => (
                                <li key={code}>
                                  {qualityReasonText(code, lang)}
                                </li>
                              ))}
                            </ul>
                          ) : (
                            <p className="rehome-field-hint">
                              {t(
                                "未偵測到明顯矛盾或風險警示，仍請人工確認。",
                                "No rule-based risk flags detected; please still review manually.",
                              )}
                            </p>
                          )}
                          <dl className="rehome-answer-dl">
                            {answerPreviewFields.map((f) => {
                              const raw = answers[f.key];
                              if (!raw) return null;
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
                      )}
                      <div className="rehome-app-actions">
                        <Link href={"/rehome/applications/" + a.id}>
                          {handedOff && a.status === "APPROVED"
                            ? t("查看交接後回報狀態", "View follow-up status")
                            : r.pet?.status === "PENDING" &&
                                a.status === "APPROVED"
                              ? t("安排交接與訊息", "Coordinate handoff")
                              : t("開啟案件詳情", "Open case details")}
                        </Link>
                        {active &&
                          a.status === "SUBMITTED" &&
                          allowedTransition(a.status, "IN_REVIEW", "staff") && (
                            <form action={transitionApplication}>
                              <input type="hidden" name="id" value={a.id} />
                              <input type="hidden" name="to" value="IN_REVIEW" />
                              <input
                                type="hidden"
                                name="expectedStatus"
                                value={a.status}
                              />
                              <input
                                type="hidden"
                                name="expectedUpdatedAt"
                                value={a.updatedAt.toISOString()}
                              />
                              <button type="submit">
                                {t("開始審核", "Start review")}
                              </button>
                            </form>
                          )}
                      </div>
                    </div>
                  ),
                )}
              </div>
            )}
            {handedOff && (
              <>
                <FollowupStatusList
                  items={handedOffApp?.followups ?? []}
                  en={en}
                />
                <div className="rehome-shared-photos">
                  <h4>
                    {t(
                      "領養人分享的近況相片",
                      "Update photos shared by the adopter",
                    )}
                  </h4>
                  {sharedPhotos.length ? (
                    <div className="album-grid">
                      {sharedPhotos.map((p) => (
                        <PhotoFigure
                          key={p.id}
                          id={p.id}
                          caption={p.caption}
                          alt={data.name + t(" 的近況相片", " update photo")}
                        >
                          <p>{p.takenAt.toISOString().slice(0, 10)}</p>
                        </PhotoFigure>
                      ))}
                    </div>
                  ) : (
                    <p className="rehome-field-hint">
                      {t(
                        "領養人尚未分享近況相片。只有對方明確選擇「分享給送養人」的照片才會出現在這裡。",
                        "No update photos have been shared with you yet. Only photos explicitly shared with the rehoming member appear here.",
                      )}
                    </p>
                  )}
                </div>
              </>
            )}
            {(r.status === "PENDING" ||
              (r.status === "PUBLISHED" &&
                r.pet?.status === "AVAILABLE" &&
                !r.pet.applications.some(
                  (a) => !["WITHDRAWN", "REJECTED"].includes(a.status),
                ))) && (
              <form action={withdraw}>
                <input type="hidden" name="id" value={r.id} />
                <button>{t("撤回送養", "Withdraw listing")}</button>
              </form>
            )}
          </article>
        );
      })}
      <h2 id="new">{t("新增送養申請", "New rehoming request")}</h2>
      <Request
        en={en}
        initial={{ city: basic.city || "", phone: basic.phone || "" }}
      />
    </section>
  );
}
