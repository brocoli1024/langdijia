import { organizationFilter } from "@/server/session";
import { accountName } from "@/lib/display";
import { recordLabel } from "@/server/recordLabel";
import { pageTitle } from "@/server/pageTitle";
import { shelterLabels } from "@/features/shelter/labels";
import quiz from "../../../messages/quiz.en.json";
import play from "../../../messages/play.en.json";
import Link from "next/link";
import { admin } from "@/server/staff";
import { db } from "@/server/db";
import { configure } from "./actions";
import { OPEN_APPLICATION_STATUSES } from "@/lib/adoption/state";
import { getPlatformSummary } from "@/server/platform";
import opsStyles from "./ops/ops.module.css";

export default async function Admin({
  searchParams,
}: {
  searchParams: Promise<{ shelterId?: string | string[] }>;
}) {
  const localize = await recordLabel();
  await admin();
  const { m, locale } = await shelterLabels();
  const query = await searchParams;
  const en = locale === "en";
  const qText = (s: string) =>
    en ? (quiz as Record<string, string>)[s] || s : s;
  const [tasks, qs, logs, shelters, users, pendingCases, summary] =
    await Promise.all([
      db.task.findMany(),
      db.quizQuestion.findMany(),
      db.auditLog.findMany({ take: 40, orderBy: { createdAt: "desc" } }),
      db.shelter.findMany({
        where: {
          ...organizationFilter,
          disabledAt: null,
        },
      }),
      db.user.findMany({
        where: {
          role: { not: "ADMIN" },
          email: { not: { endsWith: ".invalid" } },
        },
        take: 400,
        select: { id: true, name: true },
      }),
      db.adoptionApplication.findMany({
        where: {
          status: { in: [...OPEN_APPLICATION_STATUSES] },
          pet: {
            listing: { is: null },
            shelter: {
              disabledAt: null,
              staff: { none: { role: "SHELTER_STAFF" } },
              grants: { none: { user: { role: "SHELTER_STAFF" } } },
            },
          },
        },
        select: { pet: { select: { shelterId: true } } },
      }),
      getPlatformSummary(),
    ]);
  const pendingByShelter = new Map<string, number>();
  for (const row of pendingCases) {
    pendingByShelter.set(
      row.pet.shelterId,
      (pendingByShelter.get(row.pet.shelterId) ?? 0) + 1,
    );
  }
  const unstaffed = shelters
    .filter((s) => (pendingByShelter.get(s.id) ?? 0) > 0)
    .map((s) => ({
      id: s.id,
      name: s.name,
      pendingCount: pendingByShelter.get(s.id) ?? 0,
    }))
    .sort((a, b) => b.pendingCount - a.pendingCount);
  const totalPending = unstaffed.reduce((sum, s) => sum + s.pendingCount, 0);
  const rawShelterId = Array.isArray(query.shelterId)
    ? query.shelterId[0]
    : query.shelterId;
  const selectedShelterId =
    typeof rawShelterId === "string" &&
    shelters.some((s) => s.id === rawShelterId)
      ? rawShelterId
      : "";
  return (
    <section className="pm-panel">
      <Link href="/me">{m.back}</Link>
      <h1>{m.admin}</h1>

      <section aria-labelledby="ops-summary-heading">
        <h2 id="ops-summary-heading">
          {en ? "Platform Operations Summary" : "全站營運摘要"}
        </h2>
        <div className={opsStyles.kpiGrid}>
          <article className={opsStyles.kpiCard}>
            <span className={opsStyles.kpiLabel}>
              {en ? "Members" : "註冊會員"}
            </span>
            <strong className={opsStyles.kpiValue}>{summary.totalMembers}</strong>
            <span className={opsStyles.kpiMeta}>
              {en
                ? `${summary.suspendedMembers} suspended`
                : `停權中 ${summary.suspendedMembers} 人`}
            </span>
          </article>
          <article className={opsStyles.kpiCard}>
            <span className={opsStyles.kpiLabel}>
              {en ? "Pets" : "全站毛孩"}
            </span>
            <strong className={opsStyles.kpiValue}>{summary.totalPets}</strong>
            <span className={opsStyles.kpiMeta}>
              {en
                ? `${summary.takedownPets} taken down`
                : `違規下架 ${summary.takedownPets} 隻`}
            </span>
          </article>
          <article className={opsStyles.kpiCard}>
            <span className={opsStyles.kpiLabel}>
              {en ? "Pending rehoming" : "待審會員送養"}
            </span>
            <strong className={opsStyles.kpiValue}>
              {summary.pendingRehoming}
            </strong>
            <span className={opsStyles.kpiMeta}>
              {en ? "Awaiting review" : "等待平台審核"}
            </span>
          </article>
          <article className={opsStyles.kpiCard}>
            <span className={opsStyles.kpiLabel}>
              {en ? "Open adoptions" : "未結領養申請"}
            </span>
            <strong className={opsStyles.kpiValue}>
              {summary.openAdoptions}
            </strong>
            <span className={opsStyles.kpiMeta}>
              {en ? "Submitted through home visit" : "已送出至家訪階段"}
            </span>
          </article>
          <article className={opsStyles.kpiCard}>
            <span className={opsStyles.kpiLabel}>
              {en ? "Adoption success rate" : "領養成功率"}
            </span>
            <strong className={opsStyles.kpiValue}>
              {summary.success.percent}%
            </strong>
            <span className={opsStyles.kpiMeta}>
              {en
                ? `${summary.success.completedHandoffs} completed handoffs / ${summary.success.eligibleDenominator} non-draft, non-withdrawn applications`
                : `完成交接 ${summary.success.completedHandoffs} / 分母（非草稿且非撤回申請）${summary.success.eligibleDenominator}`}
            </span>
          </article>
          <article className={opsStyles.kpiCard}>
            <span className={opsStyles.kpiLabel}>
              {en ? "Shelters & Reports" : "收容所與檢舉"}
            </span>
            <strong className={opsStyles.kpiValue}>
              {summary.activeShelters} / {summary.openReports}
            </strong>
            <span className={opsStyles.kpiMeta}>
              {en
                ? `Active shelters (${summary.disabledShelters} disabled) · Open reports`
                : `啟用中收容所（停用 ${summary.disabledShelters}）· 待處理檢舉`}
            </span>
          </article>
        </div>

        <nav
          aria-label={en ? "Administration sections" : "平台營運分區導覽"}
          className={opsStyles.navGrid}
        >
          <Link href="/admin/ops?tab=members" className={opsStyles.navCard}>
            <strong>{en ? "Members & Suspension" : "會員管理與停權"}</strong>
            <span>
              {en
                ? "Search, suspend or restore member accounts"
                : "搜尋分頁、停權與復權（即時失效舊憑證）"}
            </span>
          </Link>
          <Link href="/admin/ops?tab=shelters" className={opsStyles.navCard}>
            <strong>{en ? "Physical Shelters" : "實體收容所管理"}</strong>
            <span>
              {en
                ? "Create, edit, disable or restore shelters"
                : "新增、編輯、停用與復用（保留歷史紀錄）"}
            </span>
          </Link>
          <Link href="/admin/ops?tab=pets" className={opsStyles.navCard}>
            <strong>{en ? "All Pets & Moderation" : "全站動物與下架審理"}</strong>
            <span>
              {en
                ? "Search shelter & member listings, takedown or restore"
                : "含會員刊登、獨立下架欄位不改領養狀態"}
            </span>
          </Link>
          <Link href="/admin/ops?tab=adoptions" className={opsStyles.navCard}>
            <strong>
              {en ? "Cross-Shelter Adoptions (Read-only)" : "跨所領養進度（唯讀）"}
            </strong>
            <span>
              {en
                ? "Monitor overdue, low-score, and flagged cases without deciding"
                : "檢視逾期未結、低參考分或風險標記案件，由收容所裁決"}
            </span>
          </Link>
          <Link href="/admin/ops?tab=reports" className={opsStyles.navCard}>
            <strong>
              {en
                ? `Content Reports (${summary.openReports})`
                : `檢舉案件審理（${summary.openReports}）`}
            </strong>
            <span>
              {en
                ? "Review, resolve or dismiss listing and member reports"
                : "查看、處理或駁回刊登與會員檢舉"}
            </span>
          </Link>
          <Link
            href="/admin/ops?tab=announcements"
            className={opsStyles.navCard}
          >
            <strong>
              {en
                ? `Announcements (${summary.activeAnnouncements})`
                : `公告與維護通知（${summary.activeAnnouncements}）`}
            </strong>
            <span>
              {en
                ? "Publish or unpublish site-wide plain-text notices"
                : "發布或撤下前台純文字公告與維護通知"}
            </span>
          </Link>
          <Link href="/admin/ops?tab=health" className={opsStyles.navCard}>
            <strong>{en ? "System Health" : "系統健康狀態"}</strong>
            <span>
              {en
                ? "Live read-only DB, storage readability & uptime"
                : "即時唯讀資料庫、附件儲存可讀性與運行時間"}
            </span>
          </Link>
          <Link href="/admin/rehoming" className={opsStyles.navCard}>
            <strong>
              {en
                ? `Review Rehoming (${summary.pendingRehoming})`
                : `審核會員送養申請（${summary.pendingRehoming}）`}
            </strong>
            <span>
              {en
                ? "Approve or return member rehoming submissions"
                : "既有會員送養待審佇列"}
            </span>
          </Link>
        </nav>
      </section>

      <details id="tasks" className={opsStyles.adminGroup}>
        <summary className={opsStyles.adminGroupSummary}>
          <span>{m.tasks}</span>
          <span className={opsStyles.badgeMuted}>{tasks.length}</span>
        </summary>
        <div className={opsStyles.adminGroupBody}>
          {tasks.map((t) => (
            <form key={t.id} action={configure} className="pm-task">
              <input type="hidden" name="kind" value="task" />
              <input type="hidden" name="id" value={t.id} />
              <label>
                {en
                  ? (play.taskNames as Record<string, string>)[t.key] || t.title
                  : t.title}
                <input
                  type="number"
                  min={1}
                  max={200}
                  name="reward"
                  defaultValue={t.rewardPoints}
                />
              </label>
              <label>
                <input type="checkbox" name="active" defaultChecked={t.active} />
                {m.active}
              </label>
              <button>{m.updateTask}</button>
            </form>
          ))}
        </div>
      </details>

      <details className={opsStyles.adminGroup}>
        <summary className={opsStyles.adminGroupSummary}>
          <span>{m.quiz}</span>
          <span className={opsStyles.badgeMuted}>{qs.length}</span>
        </summary>
        <div className={opsStyles.adminGroupBody}>
          {qs.map((q) => (
            <form action={configure} key={q.id}>
              <input type="hidden" name="kind" value="quiz" />
              <input type="hidden" name="id" value={q.id} />
              <p>{qText(q.question)}</p>
              <label>
                {m.question}
                <input name="question" defaultValue={q.question} />
              </label>
              <label>
                {m.answer}
                <select name="answer" defaultValue={q.answerIndex}>
                  {(JSON.parse(q.options) as string[]).map((v, i) => (
                    <option key={i} value={i}>
                      {qText(v)}
                    </option>
                  ))}
                </select>
              </label>
              <button>{m.saveQuestion}</button>
            </form>
          ))}
        </div>
      </details>

      <section id="staff" className="scroll-mt-24">
        <details
          className={opsStyles.adminGroup}
          open={Boolean(selectedShelterId || unstaffed.length > 0)}
        >
          <summary className={opsStyles.adminGroupSummary}>
            <span>{m.staff}</span>
            {unstaffed.length > 0 && (
              <span className={opsStyles.badgeWarn}>
                {en
                  ? `${unstaffed.length} unstaffed`
                  : `${unstaffed.length} 間待指派`}
              </span>
            )}
          </summary>
          <div className={opsStyles.adminGroupBody}>
            {unstaffed.length > 0 && (
              <div
                role="alert"
                className="pm-task"
                style={{ borderLeft: "4px solid var(--accent)" }}
              >
                <p>
                  <strong>
                    {en
                      ? `Unstaffed shelters with pending cases: ${unstaffed.length} (${totalPending} pending)`
                      : `尚無人員且有待處理案件：${unstaffed.length} 間收容所（共 ${totalPending} 件）`}
                  </strong>
                </p>
                <p>
                  {en
                    ? "Select a shelter to prefill below, then pick a user and submit."
                    : "點選收容所可帶入下方表單，選擇使用者並送出後才會指派。"}
                </p>
                <ul className="my-2 list-disc pl-5 space-y-1">
                  {unstaffed.map((s) => (
                    <li key={s.id}>
                      <span>
                        {localize(s.name)} ·{" "}
                        {en
                          ? `${s.pendingCount} pending`
                          : `${s.pendingCount} 件待處理`}
                      </span>{" "}
                      <Link
                        prefetch={false}
                        href={`/admin?shelterId=${encodeURIComponent(s.id)}#staff`}
                        style={{
                          color: "var(--accent)",
                          textDecoration: "underline",
                        }}
                      >
                        {en ? "Select shelter" : "選取收容所"}
                      </Link>
                    </li>
                  ))}
                </ul>
              </div>
            )}
            <form key={selectedShelterId} action={configure}>
              <input type="hidden" name="kind" value="staff" />
              <label>
                {m.user}
                <select name="id" required defaultValue="">
                  <option value="">
                    {en ? "Select a user" : "請選擇使用者"}
                  </option>
                  {users.map((v) => (
                    <option key={v.id} value={v.id}>
                      {accountName(v.id, v.name, en)}
                    </option>
                  ))}
                </select>
              </label>
              <label>
                {m.shelter}
                <select
                  name="shelterId"
                  required
                  defaultValue={selectedShelterId || undefined}
                >
                  {shelters.map((s) => (
                    <option key={s.id} value={s.id}>
                      {localize(s.name)}
                    </option>
                  ))}
                </select>
              </label>
              <label>
                {en ? "Access" : "管理權限"}
                <select name="access">
                  <option value="grant">
                    {en
                      ? "Add shelter, keep existing access"
                      : "新增管理權限，保留原有收容所"}
                  </option>
                  <option value="revoke">
                    {en
                      ? "Remove additional shelter only"
                      : "移除額外授權（保留主收容所）"}
                  </option>
                </select>
              </label>
              <button>{en ? "Apply" : "套用權限"}</button>
            </form>
          </div>
        </details>
      </section>

      <details className={opsStyles.adminGroup}>
        <summary className={opsStyles.adminGroupSummary}>
          <span>{m.audit}</span>
          <span className={opsStyles.badgeMuted}>{logs.length}</span>
        </summary>
        <div className={opsStyles.adminGroupBody}>
          {logs.map((l) => (
            <p key={l.id}>
              {l.createdAt.toLocaleString(locale, { timeZone: "Asia/Taipei" })}{" "}
              · {l.entity} · {l.action}
            </p>
          ))}
        </div>
      </details>
    </section>
  );
}

export const generateMetadata = pageTitle("管理後台", "Administration");
