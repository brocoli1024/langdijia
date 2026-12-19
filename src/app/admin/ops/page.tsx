import Link from "next/link";
import { admin } from "@/server/staff";
import { language } from "@/server/language";
import { pageTitle } from "@/server/pageTitle";
import { accountName, display } from "@/lib/display";
import { label as adoptionLabel } from "@/features/adoption/labels";
import {
  ANNOUNCEMENT_SEVERITIES,
  listAnnouncements,
  listCrossShelterAdoptions,
  listMembers,
  listPlatformPets,
  listReports,
  listShelters,
} from "@/server/platform";
import { formatUptime, getPlatformHealth } from "@/server/platform-health";
import {
  memberStatusAction,
  petModerationAction,
  publishAnnouncementAction,
  reviewReportAction,
  saveShelterAction,
  shelterStatusAction,
  unpublishAnnouncementAction,
} from "./actions";
import styles from "./ops.module.css";

type TabKey =
  | "members"
  | "shelters"
  | "pets"
  | "adoptions"
  | "reports"
  | "announcements"
  | "health";

const TABS: readonly { key: TabKey; zh: string; en: string }[] = [
  { key: "members", zh: "會員管理", en: "Members" },
  { key: "shelters", zh: "收容所管理", en: "Shelters" },
  { key: "pets", zh: "全站動物", en: "All Pets" },
  { key: "adoptions", zh: "跨所領養（唯讀）", en: "Adoptions (Read-only)" },
  { key: "reports", zh: "檢舉審理", en: "Reports" },
  { key: "announcements", zh: "公告通知", en: "Announcements" },
  { key: "health", zh: "系統健康", en: "System Health" },
];

const FEEDBACK: Record<string, [zh: string, en: string]> = {
  MEMBER_SUSPENDED: [
    "已停權該會員，並立即使舊登入憑證失效。",
    "Member suspended and existing session tokens invalidated.",
  ],
  MEMBER_RESTORED: ["已恢復該會員權限。", "Member account restored."],
  SHELTER_CREATED: ["已新增實體收容所。", "Physical shelter created."],
  SHELTER_UPDATED: ["已更新收容所資料。", "Shelter details updated."],
  SHELTER_DISABLED: [
    "已停用收容所（已保留全部歷史紀錄）。",
    "Shelter disabled with historical records preserved.",
  ],
  SHELTER_RESTORED: ["已重新啟用收容所。", "Shelter restored."],
  PET_TAKEDOWN: [
    "已違規下架該毛孩刊登（未更動原本領養狀態）。",
    "Pet listing taken down without altering adoption status.",
  ],
  PET_RESTORED: [
    "已恢復該毛孩刊登可見性。",
    "Pet listing visibility restored.",
  ],
  REPORT_RESOLVED: ["已將檢舉案件標記為已處理。", "Report marked as resolved."],
  REPORT_DISMISSED: ["已駁回該檢舉案件。", "Report dismissed."],
  ANNOUNCEMENT_PUBLISHED: [
    "已發布系統公告（前台以純文字顯示）。",
    "Announcement published (rendered as plain text).",
  ],
  ANNOUNCEMENT_UNPUBLISHED: ["已撤下該則公告。", "Announcement unpublished."],
  INVALID_INPUT: [
    "輸入資料不完整或未勾選確認操作，請檢查後重試。",
    "Invalid input or missing confirmation checkbox. Please check and retry.",
  ],
  NOT_FOUND: ["找不到指定的目標資料。", "Target record was not found."],
  CANNOT_TARGET_SELF: [
    "禁止停權或復權目前登入的自己的帳號。",
    "You cannot suspend or restore your own account.",
  ],
  CANNOT_TARGET_ADMIN: [
    "禁止停權任何管理員（ADMIN）帳號。",
    "ADMIN accounts cannot be suspended.",
  ],
  SHELTER_HAS_ACTIVE_CASES: [
    "此收容所尚有未結領養申請或待交接案件，已拒絕停用。",
    "Cannot disable this shelter while open adoption applications or pending handoffs exist.",
  ],
  ALREADY_REVIEWED: [
    "此檢舉案件已完成審理。",
    "This report has already been reviewed.",
  ],
  ALREADY_UNPUBLISHED: [
    "此公告已經撤下。",
    "This announcement is already unpublished.",
  ],
};

function first(v: string | string[] | undefined): string {
  return Array.isArray(v) ? (v[0] ?? "") : (v ?? "");
}

function formatDate(d: Date | null | undefined, en: boolean): string {
  if (!d) return "—";
  return d.toLocaleString(en ? "en-US" : "zh-TW", {
    timeZone: "Asia/Taipei",
  });
}

function buildUrl(
  tab: TabKey,
  params: Record<string, string | undefined>,
): string {
  const sp = new URLSearchParams({ tab });
  for (const [k, v] of Object.entries(params)) {
    if (v) sp.set(k, v);
  }
  return "/admin/ops?" + sp.toString();
}

export default async function AdminOpsPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const actor = await admin();
  const t = await language();
  const en = t("zh", "en") === "en";
  const sp = await searchParams;

  const rawTab = first(sp.tab);
  const tab: TabKey = TABS.some((item) => item.key === rawTab)
    ? (rawTab as TabKey)
    : "members";
  const q = first(sp.q);
  const status = first(sp.status);
  const role = first(sp.role);
  const species = first(sp.species);
  const moderation = first(sp.moderation);
  const source = first(sp.source);
  const shelterId = first(sp.shelterId);
  const risk = first(sp.risk);
  const targetType = first(sp.targetType);
  const page = first(sp.page);
  const okCode = first(sp.ok);
  const errorCode = first(sp.error);

  const feedbackMsg = (code: string) => {
    const pair = FEEDBACK[code];
    return pair ? (en ? pair[1] : pair[0]) : code;
  };

  return (
    <section className={styles.shell}>
      <Link href="/admin" className={styles.backLink}>
        ← {t("返回管理後台首頁", "Back to Admin Home")}
      </Link>

      <header className={styles.header}>
        <div>
          <h1>{t("平台營運控制台", "Platform Operations Console")}</h1>
          <p className={styles.subtitle}>
            {t(
              "集中管理會員、實體收容所、全站動物下架、跨所唯讀領養監控、檢舉審理、系統公告與健康狀態。",
              "Manage members, physical shelters, pet moderation, read-only adoption oversight, reports, announcements, and system health.",
            )}
          </p>
        </div>
      </header>

      <nav
        aria-label={t("營運功能分頁", "Operations sections")}
        className={styles.tabs}
      >
        {TABS.map((item) => (
          <Link
            key={item.key}
            href={`/admin/ops?tab=${item.key}`}
            className={styles.tab}
            aria-current={tab === item.key ? "page" : undefined}
          >
            {en ? item.en : item.zh}
          </Link>
        ))}
      </nav>

      {okCode && (
        <p role="status" className={styles.feedbackOk}>
          {feedbackMsg(okCode)}
        </p>
      )}
      {errorCode && (
        <p role="alert" className={styles.feedbackError}>
          {feedbackMsg(errorCode)}
        </p>
      )}

      {tab === "members" && (
        <MembersTab
          actorId={actor.id}
          en={en}
          q={q}
          status={status}
          role={role}
          page={page}
        />
      )}
      {tab === "shelters" && <SheltersTab en={en} q={q} status={status} />}
      {tab === "pets" && (
        <PetsTab
          en={en}
          q={q}
          species={species}
          status={status}
          moderation={moderation}
          source={source}
          page={page}
        />
      )}
      {tab === "adoptions" && (
        <AdoptionsTab
          en={en}
          q={q}
          status={status}
          shelterId={shelterId}
          risk={risk}
          page={page}
        />
      )}
      {tab === "reports" && (
        <ReportsTab
          en={en}
          status={status}
          targetType={targetType}
          page={page}
        />
      )}
      {tab === "announcements" && <AnnouncementsTab en={en} />}
      {tab === "health" && <HealthTab en={en} />}
    </section>
  );
}

async function MembersTab({
  actorId,
  en,
  q,
  status,
  role,
  page,
}: {
  actorId: string;
  en: boolean;
  q: string;
  status: string;
  role: string;
  page: string;
}) {
  const data = await listMembers({ q, status, role, page });
  return (
    <div>
      <form method="get" action="/admin/ops" className={styles.filterForm}>
        <input type="hidden" name="tab" value="members" />
        <label className={styles.field}>
          {en ? "Search name / email / ID" : "搜尋姓名 / Email / ID"}
          <input name="q" type="search" defaultValue={q} maxLength={80} />
        </label>
        <label className={styles.field}>
          {en ? "Account status" : "帳號狀態"}
          <select name="status" defaultValue={status}>
            <option value="">{en ? "All" : "全部"}</option>
            <option value="active">{en ? "Active" : "正常"}</option>
            <option value="suspended">{en ? "Suspended" : "已停權"}</option>
          </select>
        </label>
        <label className={styles.field}>
          {en ? "Role" : "角色"}
          <select name="role" defaultValue={role}>
            <option value="">{en ? "All" : "全部"}</option>
            <option value="ADOPTER">{en ? "Adopter" : "一般會員"}</option>
            <option value="SHELTER_STAFF">
              {en ? "Shelter staff" : "收容所人員"}
            </option>
            <option value="ADMIN">{en ? "Admin" : "管理員"}</option>
          </select>
        </label>
        <button type="submit" className={styles.button}>
          {en ? "Filter" : "搜尋篩選"}
        </button>
      </form>

      <p className={styles.subtitle}>
        {en
          ? `Showing ${data.items.length} of ${data.total} members. Self and ADMIN accounts cannot be suspended.`
          : `共 ${data.total} 位會員，目前顯示 ${data.items.length} 筆。禁止停權自己與所有 ADMIN 帳號。`}
      </p>

      <div className={styles.cardList}>
        {data.items.length === 0 ? (
          <p className={styles.empty}>
            {en ? "No matching members." : "查無符合條件的會員。"}
          </p>
        ) : (
          data.items.map((u) => {
            const isProtected = u.id === actorId || u.role === "ADMIN";
            const isSuspended = Boolean(u.suspendedAt);
            return (
              <article key={u.id} className={styles.card}>
                <div className={styles.cardHeader}>
                  <h2 className={styles.cardTitle}>
                    {accountName(u.id, u.name, en)}
                  </h2>
                  <div className={styles.badgeRow}>
                    <span className={styles.badgeMuted}>{u.role}</span>
                    {isSuspended ? (
                      <span className={styles.badgeDanger}>
                        {en ? "Suspended" : "已停權"}
                      </span>
                    ) : (
                      <span className={styles.badgeOk}>
                        {en ? "Active" : "正常"}
                      </span>
                    )}
                    {u.isDemo && (
                      <span className={styles.badgeMuted}>
                        {en ? "Demo" : "示範帳號"}
                      </span>
                    )}
                  </div>
                </div>
                <div className={styles.metaRow}>
                  <span>ID: {u.id}</span>
                  <span>Email: {u.email}</span>
                  {u.shelter && (
                    <span>
                      {en ? "Shelter: " : "主收容所："}
                      {display(u.shelter.name, en)}
                    </span>
                  )}
                  <span>
                    {en ? "Created: " : "註冊時間："}
                    {formatDate(u.createdAt, en)}
                  </span>
                </div>
                {isSuspended && (
                  <p className={styles.metaRow}>
                    <strong>
                      {en ? "Suspension reason: " : "停權原因："}
                    </strong>
                    {u.suspendedReason || "—"} ({formatDate(u.suspendedAt, en)})
                  </p>
                )}

                {isProtected ? (
                  <p className={styles.metaRow}>
                    {en
                      ? "Protected account (self or ADMIN): suspension disabled."
                      : "受保護帳號（本人或 ADMIN）：禁止停權。"}
                  </p>
                ) : (
                  <form action={memberStatusAction} className={styles.actionForm}>
                    <input type="hidden" name="userId" value={u.id} />
                    <input
                      type="hidden"
                      name="action"
                      value={isSuspended ? "restore" : "suspend"}
                    />
                    <label className={styles.field}>
                      {isSuspended
                        ? en
                          ? "Restore reason (required)"
                          : "復權原因（必填）"
                        : en
                          ? "Suspension reason (required)"
                          : "停權原因（必填）"}
                      <input
                        name="reason"
                        required
                        minLength={3}
                        maxLength={300}
                        placeholder={
                          isSuspended
                            ? en
                              ? "Reason to restore account"
                              : "請輸入恢復權限原因"
                            : en
                              ? "Reason to suspend account"
                              : "請輸入停權原因"
                        }
                      />
                    </label>
                    <label className={styles.confirmLabel}>
                      <input type="checkbox" name="confirm" required />
                      {isSuspended
                        ? en
                          ? "Confirm restoring this member account"
                          : "確認恢復此會員帳號權限"
                        : en
                          ? "Confirm suspending this member and invalidating active sessions"
                          : "確認停權此會員並立即失效其現有登入憑證"}
                    </label>
                    <div className={styles.actionsRow}>
                      <button
                        type="submit"
                        className={
                          isSuspended ? styles.button : styles.buttonDanger
                        }
                      >
                        {isSuspended
                          ? en
                            ? "Restore member"
                            : "恢復會員權限"
                          : en
                            ? "Suspend member"
                            : "停權此會員"}
                      </button>
                    </div>
                  </form>
                )}
              </article>
            );
          })
        )}
      </div>

      <Pagination
        en={en}
        page={data.page}
        pages={data.pages}
        total={data.total}
        href={(p) =>
          buildUrl("members", { q, status, role, page: String(p) })
        }
      />
    </div>
  );
}

async function SheltersTab({
  en,
  q,
  status,
}: {
  en: boolean;
  q: string;
  status: string;
}) {
  const shelters = await listShelters({ q, status });
  return (
    <div>
      <article className={styles.card} style={{ marginBottom: 18 }}>
        <h2 className={styles.cardTitle}>
          {en ? "Add physical shelter" : "新增實體收容所"}
        </h2>
        <p className={styles.subtitle}>
          {en
            ? "Excludes virtual member rehoming organizations. History is always preserved when disabled."
            : "僅管理實體收容所，排除會員送養虛擬組織；停用後將保留所有歷史紀錄。"}
        </p>
        <form action={saveShelterAction} className={styles.actionForm}>
          <div className={styles.inlineGrid}>
            <label className={styles.field}>
              {en ? "Shelter name" : "收容所名稱"}
              <input name="name" required minLength={2} maxLength={80} />
            </label>
            <label className={styles.field}>
              {en ? "City" : "縣市"}
              <input name="city" required minLength={2} maxLength={24} />
            </label>
            <label className={styles.field}>
              {en ? "District" : "行政區"}
              <input name="district" maxLength={24} />
            </label>
            <label className={styles.field}>
              {en ? "Contact email" : "聯絡信箱"}
              <input name="contactEmail" type="email" required maxLength={160} />
            </label>
            <label className={styles.field}>
              {en ? "Phone" : "聯絡電話"}
              <input name="phone" required minLength={4} maxLength={40} />
            </label>
          </div>
          <label className={styles.field}>
            {en ? "Description" : "簡介"}
            <textarea name="description" required minLength={4} maxLength={600} />
          </label>
          <div className={styles.actionsRow}>
            <button type="submit" className={styles.button}>
              {en ? "Create shelter" : "新增收容所"}
            </button>
          </div>
        </form>
      </article>

      <form method="get" action="/admin/ops" className={styles.filterForm}>
        <input type="hidden" name="tab" value="shelters" />
        <label className={styles.field}>
          {en ? "Search shelter / city" : "搜尋收容所 / 縣市"}
          <input name="q" type="search" defaultValue={q} maxLength={80} />
        </label>
        <label className={styles.field}>
          {en ? "Status" : "狀態"}
          <select name="status" defaultValue={status}>
            <option value="">{en ? "All" : "全部"}</option>
            <option value="active">{en ? "Active" : "啟用中"}</option>
            <option value="disabled">{en ? "Disabled" : "已停用"}</option>
          </select>
        </label>
        <button type="submit" className={styles.button}>
          {en ? "Filter" : "搜尋篩選"}
        </button>
      </form>

      <div className={styles.cardList}>
        {shelters.length === 0 ? (
          <p className={styles.empty}>
            {en ? "No matching shelters." : "查無符合條件的實體收容所。"}
          </p>
        ) : (
          shelters.map((s) => {
            const isDisabled = Boolean(s.disabledAt);
            const hasBlockingCases =
              s.openApplications > 0 || s.pendingHandoffs > 0;
            return (
              <article key={s.id} className={styles.card}>
                <div className={styles.cardHeader}>
                  <h2 className={styles.cardTitle}>
                    {display(s.name, en)} ({display(s.city, en)}
                    {s.district ? ` · ${s.district}` : ""})
                  </h2>
                  <div className={styles.badgeRow}>
                    {isDisabled ? (
                      <span className={styles.badgeDanger}>
                        {en ? "Disabled" : "已停用"}
                      </span>
                    ) : (
                      <span className={styles.badgeOk}>
                        {en ? "Active" : "啟用中"}
                      </span>
                    )}
                    {hasBlockingCases && (
                      <span className={styles.badgeWarn}>
                        {en
                          ? `${s.openApplications} open / ${s.pendingHandoffs} pending handoff`
                          : `未結 ${s.openApplications} 件 / 待交接 ${s.pendingHandoffs} 件`}
                      </span>
                    )}
                  </div>
                </div>
                <div className={styles.metaRow}>
                  <span>ID: {s.id}</span>
                  <span>
                    {en ? "Pets: " : "毛孩："}
                    {s._count.pets}
                  </span>
                  <span>
                    {en ? "Staff: " : "人員："}
                    {s._count.staff + s._count.grants}
                  </span>
                  <span>{s.contactEmail}</span>
                  <span>{s.phone}</span>
                </div>
                <p>{s.description}</p>
                {isDisabled && (
                  <p className={styles.metaRow}>
                    <strong>
                      {en ? "Disabled reason: " : "停用原因："}
                    </strong>
                    {s.disabledReason || "—"} ({formatDate(s.disabledAt, en)})
                  </p>
                )}

                <details className={styles.detailsBox}>
                  <summary>{en ? "Edit shelter details" : "編輯收容所資料"}</summary>
                  <form action={saveShelterAction} className={styles.actionForm}>
                    <input type="hidden" name="id" value={s.id} />
                    <div className={styles.inlineGrid}>
                      <label className={styles.field}>
                        {en ? "Name" : "名稱"}
                        <input
                          name="name"
                          required
                          minLength={2}
                          maxLength={80}
                          defaultValue={s.name}
                        />
                      </label>
                      <label className={styles.field}>
                        {en ? "City" : "縣市"}
                        <input
                          name="city"
                          required
                          minLength={2}
                          maxLength={24}
                          defaultValue={s.city}
                        />
                      </label>
                      <label className={styles.field}>
                        {en ? "District" : "行政區"}
                        <input
                          name="district"
                          maxLength={24}
                          defaultValue={s.district}
                        />
                      </label>
                      <label className={styles.field}>
                        {en ? "Contact email" : "聯絡信箱"}
                        <input
                          name="contactEmail"
                          type="email"
                          required
                          maxLength={160}
                          defaultValue={s.contactEmail}
                        />
                      </label>
                      <label className={styles.field}>
                        {en ? "Phone" : "電話"}
                        <input
                          name="phone"
                          required
                          minLength={4}
                          maxLength={40}
                          defaultValue={s.phone}
                        />
                      </label>
                    </div>
                    <label className={styles.field}>
                      {en ? "Description" : "簡介"}
                      <textarea
                        name="description"
                        required
                        minLength={4}
                        maxLength={600}
                        defaultValue={s.description}
                      />
                    </label>
                    <div className={styles.actionsRow}>
                      <button type="submit" className={styles.button}>
                        {en ? "Save changes" : "儲存收容所變更"}
                      </button>
                    </div>
                  </form>
                </details>

                <form action={shelterStatusAction} className={styles.actionForm}>
                  <input type="hidden" name="shelterId" value={s.id} />
                  <input
                    type="hidden"
                    name="action"
                    value={isDisabled ? "restore" : "disable"}
                  />
                  <label className={styles.field}>
                    {isDisabled
                      ? en
                        ? "Restore reason (required)"
                        : "復用原因（必填）"
                      : en
                        ? "Disable reason (required)"
                        : "停用原因（必填）"}
                    <input
                      name="reason"
                      required
                      minLength={3}
                      maxLength={300}
                    />
                  </label>
                  <label className={styles.confirmLabel}>
                    <input type="checkbox" name="confirm" required />
                    {isDisabled
                      ? en
                        ? "Confirm restoring this shelter"
                        : "確認重新啟用此收容所"
                      : en
                        ? "Confirm disabling this shelter (blocks new applications, recommendations, and staff access)"
                        : "確認停用此收容所（將禁止新申請、公開推薦與後台存取，保留歷史）"}
                  </label>
                  <div className={styles.actionsRow}>
                    <button
                      type="submit"
                      className={
                        isDisabled ? styles.button : styles.buttonDanger
                      }
                    >
                      {isDisabled
                        ? en
                          ? "Restore shelter"
                          : "重新啟用收容所"
                        : en
                          ? "Disable shelter"
                          : "停用收容所"}
                    </button>
                  </div>
                </form>
              </article>
            );
          })
        )}
      </div>
    </div>
  );
}

async function PetsTab({
  en,
  q,
  species,
  status,
  moderation,
  source,
  page,
}: {
  en: boolean;
  q: string;
  species: string;
  status: string;
  moderation: string;
  source: string;
  page: string;
}) {
  const data = await listPlatformPets({
    q,
    species,
    status,
    moderation,
    source,
    page,
  });
  return (
    <div>
      <form method="get" action="/admin/ops" className={styles.filterForm}>
        <input type="hidden" name="tab" value="pets" />
        <label className={styles.field}>
          {en ? "Search name / breed / ID / shelter" : "搜尋名字 / 品種 / ID / 收容所"}
          <input name="q" type="search" defaultValue={q} maxLength={80} />
        </label>
        <label className={styles.field}>
          {en ? "Species" : "種類"}
          <select name="species" defaultValue={species}>
            <option value="">{en ? "All" : "全部"}</option>
            <option value="CAT">{en ? "Cat" : "貓"}</option>
            <option value="DOG">{en ? "Dog" : "狗"}</option>
          </select>
        </label>
        <label className={styles.field}>
          {en ? "Adoption status" : "領養狀態"}
          <select name="status" defaultValue={status}>
            <option value="">{en ? "All" : "全部"}</option>
            {[
              "AVAILABLE",
              "PENDING",
              "HOLD",
              "ADOPTED",
              "TRANSFERRED",
              "DECEASED",
            ].map((s) => (
              <option key={s} value={s}>
                {s}
              </option>
            ))}
          </select>
        </label>
        <label className={styles.field}>
          {en ? "Moderation" : "下架狀態"}
          <select name="moderation" defaultValue={moderation}>
            <option value="">{en ? "All" : "全部"}</option>
            <option value="VISIBLE">{en ? "Visible" : "正常顯示"}</option>
            <option value="TAKEDOWN">{en ? "Taken down" : "違規下架"}</option>
          </select>
        </label>
        <label className={styles.field}>
          {en ? "Source" : "刊登來源"}
          <select name="source" defaultValue={source}>
            <option value="">{en ? "All" : "全部"}</option>
            <option value="shelter">{en ? "Shelter" : "實體收容所"}</option>
            <option value="rehome">{en ? "Member listing" : "會員送養"}</option>
          </select>
        </label>
        <button type="submit" className={styles.button}>
          {en ? "Filter" : "搜尋篩選"}
        </button>
      </form>

      <p className={styles.subtitle}>
        {en
          ? `Showing ${data.items.length} of ${data.total} pets. Moderation takedown uses an independent field and never alters adoption status.`
          : `共 ${data.total} 隻動物，目前顯示 ${data.items.length} 筆。違規下架使用獨立欄位，不更動領養狀態且不可被收容所覆蓋。`}
      </p>

      <div className={styles.cardList}>
        {data.items.length === 0 ? (
          <p className={styles.empty}>
            {en ? "No matching pets." : "查無符合條件的動物。"}
          </p>
        ) : (
          data.items.map((p) => {
            const isTakedown = p.moderationStatus === "TAKEDOWN";
            return (
              <article key={p.id} className={styles.card}>
                <div className={styles.cardHeader}>
                  <h2 className={styles.cardTitle}>
                    {display(p.name, en)} ({display(p.breed, en)})
                  </h2>
                  <div className={styles.badgeRow}>
                    <span className={styles.badgeMuted}>{p.status}</span>
                    {isTakedown ? (
                      <span className={styles.badgeDanger}>
                        {en ? "Taken down" : "違規下架"}
                      </span>
                    ) : (
                      <span className={styles.badgeOk}>
                        {en ? "Visible" : "公開可見"}
                      </span>
                    )}
                    {p.listing ? (
                      <span className={styles.badgeWarn}>
                        {en ? "Member listing" : "會員送養"}
                      </span>
                    ) : (
                      <span className={styles.badgeMuted}>
                        {display(p.shelter.name, en)}
                      </span>
                    )}
                  </div>
                </div>
                <div className={styles.metaRow}>
                  <span>ID: {p.id}</span>
                  <span>{display(p.shelter.city, en)}</span>
                  {p.listing && (
                    <span>
                      {en ? "Owner: " : "送養會員："}
                      {accountName(p.listing.ownerId, p.listing.owner.name, en)}
                    </span>
                  )}
                  {!isTakedown && (
                    <Link href={`/pets/${p.id}`} style={{ textDecoration: "underline" }}>
                      {en ? "Public profile" : "檢視公開頁"}
                    </Link>
                  )}
                </div>
                {isTakedown && (
                  <p className={styles.metaRow}>
                    <strong>
                      {en ? "Takedown reason: " : "下架原因："}
                    </strong>
                    {p.moderationReason || "—"} ({formatDate(p.moderatedAt, en)})
                  </p>
                )}

                <form action={petModerationAction} className={styles.actionForm}>
                  <input type="hidden" name="petId" value={p.id} />
                  <input
                    type="hidden"
                    name="action"
                    value={isTakedown ? "restore" : "takedown"}
                  />
                  <label className={styles.field}>
                    {isTakedown
                      ? en
                        ? "Restore reason (required)"
                        : "復架原因（必填）"
                      : en
                        ? "Takedown reason (required)"
                        : "違規下架原因（必填）"}
                    <input
                      name="reason"
                      required
                      minLength={3}
                      maxLength={300}
                    />
                  </label>
                  <label className={styles.confirmLabel}>
                    <input type="checkbox" name="confirm" required />
                    {isTakedown
                      ? en
                        ? "Confirm restoring public visibility for this pet"
                        : "確認恢復此毛孩之公開可見性"
                      : en
                        ? "Confirm taking down this pet (blocks profile, discovery, apply, and member photos)"
                        : "確認違規下架（將擋公開詳情、推薦、申請與公開會員照片）"}
                  </label>
                  <div className={styles.actionsRow}>
                    <button
                      type="submit"
                      className={
                        isTakedown ? styles.button : styles.buttonDanger
                      }
                    >
                      {isTakedown
                        ? en
                          ? "Restore listing"
                          : "復架此刊登"
                        : en
                          ? "Take down listing"
                          : "違規下架"}
                    </button>
                  </div>
                </form>
              </article>
            );
          })
        )}
      </div>

      <Pagination
        en={en}
        page={data.page}
        pages={data.pages}
        total={data.total}
        href={(p) =>
          buildUrl("pets", {
            q,
            species,
            status,
            moderation,
            source,
            page: String(p),
          })
        }
      />
    </div>
  );
}

async function AdoptionsTab({
  en,
  q,
  status,
  shelterId,
  risk,
  page,
}: {
  en: boolean;
  q: string;
  status: string;
  shelterId: string;
  risk: string;
  page: string;
}) {
  const data = await listCrossShelterAdoptions({
    q,
    status,
    shelterId,
    risk,
    page,
  });
  return (
    <div>
      <div className={styles.readOnlyNotice} role="note">
        <strong>
          {en ? "Read-only oversight: " : "跨所唯讀監控："}
        </strong>
        {en
          ? "Platform administrators can monitor progress, overdue status, stored suitability scores (for reference only), and risk flags here, without viewing private answers or making adoption decisions. Only assigned shelter staff or listing owners can decide cases."
          : "平台管理員僅可檢視進度摘要、逾期狀態、儲存合適度分數（僅供參考，不等同申請人可信度）與風險標記，不顯示申請私密資料，亦不提供任何審核決策或狀態變更操作；領養結果一律由所屬收容所人員（staff）或送養人裁定。"}
      </div>

      <div className={styles.kpiGrid}>
        <article className={styles.kpiCard}>
          <span className={styles.kpiLabel}>
            {en ? "Filtered cases" : "符合條件案件"}
          </span>
          <strong className={styles.kpiValue}>{data.total}</strong>
        </article>
        <article className={styles.kpiCard}>
          <span className={styles.kpiLabel}>
            {en ? "Overdue open (7+ days)" : "逾期未結（7 天以上）"}
          </span>
          <strong className={styles.kpiValue}>{data.overdueCount}</strong>
        </article>
        <article className={styles.kpiCard}>
          <span className={styles.kpiLabel}>
            {en ? "Low score or risk flags" : "低分或風險標記"}
          </span>
          <strong className={styles.kpiValue}>
            {data.lowScoreOrFlaggedCount}
          </strong>
        </article>
      </div>

      <form method="get" action="/admin/ops" className={styles.filterForm}>
        <input type="hidden" name="tab" value="adoptions" />
        <label className={styles.field}>
          {en ? "Search pet / shelter / ID" : "搜尋毛孩 / 收容所 / 案件 ID"}
          <input name="q" type="search" defaultValue={q} maxLength={80} />
        </label>
        <label className={styles.field}>
          {en ? "Status" : "進度狀態"}
          <select name="status" defaultValue={status}>
            <option value="">{en ? "All non-draft" : "全部非草稿"}</option>
            {[
              "SUBMITTED",
              "IN_REVIEW",
              "NEED_INFO",
              "HOME_VISIT",
              "APPROVED",
              "REJECTED",
              "WITHDRAWN",
            ].map((s) => (
              <option key={s} value={s}>
                {adoptionLabel(s, en ? "en" : "zh-TW")}
              </option>
            ))}
          </select>
        </label>
        <label className={styles.field}>
          {en ? "Shelter" : "收容所"}
          <select name="shelterId" defaultValue={shelterId}>
            <option value="">{en ? "All shelters" : "全部收容所"}</option>
            {data.shelters.map((s) => (
              <option key={s.id} value={s.id}>
                {display(s.name, en)}
              </option>
            ))}
          </select>
        </label>
        <label className={styles.field}>
          {en ? "Risk filter" : "風險篩選"}
          <select name="risk" defaultValue={risk === "low_trust" ? "low_score" : risk}>
            <option value="">{en ? "All" : "全部"}</option>
            <option value="overdue">{en ? "Overdue open" : "逾期未結"}</option>
            <option value="low_score">
              {en ? "Low score or risk flags" : "低分或風險標記"}
            </option>
            <option value="flagged">
              {en ? "Any alert (overdue / low score / flags)" : "任一警示（逾期 / 低分 / 標記）"}
            </option>
          </select>
        </label>
        <button type="submit" className={styles.button}>
          {en ? "Filter" : "搜尋篩選"}
        </button>
      </form>

      <div className={styles.cardList}>
        {data.items.length === 0 ? (
          <p className={styles.empty}>
            {en ? "No matching adoption cases." : "查無符合條件的領養進度。"}
          </p>
        ) : (
          data.items.map((a) => (
            <article key={a.id} className={styles.card}>
              <div className={styles.cardHeader}>
                <h2 className={styles.cardTitle}>
                  {display(a.pet.name, en)} ·{" "}
                  {a.pet.listing
                    ? en
                      ? "Member listing"
                      : "會員送養"
                    : display(a.pet.shelter.name, en)}
                </h2>
                <div className={styles.badgeRow}>
                  <span className={styles.badgeMuted}>
                    {adoptionLabel(a.status, en ? "en" : "zh-TW")}
                  </span>
                  {a.journey && (
                    <span className={styles.badgeOk}>
                      {en ? "Handoff completed" : "已完成交接"}
                    </span>
                  )}
                  {a.risk.overdue && (
                    <span className={styles.badgeDanger}>
                      {en
                        ? `Overdue (${a.risk.daysSinceActivity}d)`
                        : `逾期未結（${a.risk.daysSinceActivity} 天）`}
                    </span>
                  )}
                  {a.risk.lowScoreOrFlagged && (
                    <span className={styles.badgeWarn}>
                      {a.risk.lowScore && a.risk.hasRiskFlags
                        ? en
                          ? "Low score & risk flags"
                          : "低參考分且有風險標記"
                        : a.risk.hasRiskFlags
                          ? en
                            ? "Risk flags"
                            : "有風險標記"
                          : en
                            ? "Low reference score"
                            : "參考分偏低"}
                    </span>
                  )}
                </div>
              </div>
              <div className={styles.metaRow}>
                <span>ID: {a.id}</span>
                <span>
                  {en ? "Applicant: " : "申請人："}
                  {a.user
                    ? accountName(a.user.id, a.user.name, en)
                    : en
                      ? "Anonymized"
                      : "已匿名"}
                </span>
                <span>
                  {en
                    ? "Stored score (reference only): "
                    : "儲存合適度（僅供參考）："}
                  {a.suitabilityScore}
                </span>
                <span>
                  {en
                    ? `Flags: ${a.risk.hardFlagCount} hard / ${a.risk.softFlagCount} soft`
                    : `風險旗標：強 ${a.risk.hardFlagCount} / 提醒 ${a.risk.softFlagCount}`}
                </span>
                <span>
                  {en ? "Updated: " : "最後更新："}
                  {formatDate(a.updatedAt, en)}
                </span>
              </div>
            </article>
          ))
        )}
      </div>

      <Pagination
        en={en}
        page={data.page}
        pages={data.pages}
        total={data.total}
        href={(p) =>
          buildUrl("adoptions", {
            q,
            status,
            shelterId,
            risk,
            page: String(p),
          })
        }
      />
    </div>
  );
}

async function ReportsTab({
  en,
  status,
  targetType,
  page,
}: {
  en: boolean;
  status: string;
  targetType: string;
  page: string;
}) {
  const data = await listReports({ status, targetType, page });
  return (
    <div>
      <form method="get" action="/admin/ops" className={styles.filterForm}>
        <input type="hidden" name="tab" value="reports" />
        <label className={styles.field}>
          {en ? "Status" : "處理狀態"}
          <select name="status" defaultValue={status || "OPEN"}>
            <option value="OPEN">{en ? "Open" : "待處理"}</option>
            <option value="RESOLVED">{en ? "Resolved" : "已處理"}</option>
            <option value="DISMISSED">{en ? "Dismissed" : "已駁回"}</option>
            <option value="ALL">{en ? "All" : "全部"}</option>
          </select>
        </label>
        <label className={styles.field}>
          {en ? "Target type" : "檢舉對象"}
          <select name="targetType" defaultValue={targetType}>
            <option value="">{en ? "All" : "全部"}</option>
            <option value="PET">{en ? "Pet listing" : "毛孩刊登"}</option>
            <option value="USER">{en ? "Member" : "會員帳號"}</option>
          </select>
        </label>
        <button type="submit" className={styles.button}>
          {en ? "Filter" : "篩選"}
        </button>
      </form>

      <div className={styles.cardList}>
        {data.items.length === 0 ? (
          <p className={styles.empty}>
            {en ? "No matching reports." : "目前沒有符合條件的檢舉案件。"}
          </p>
        ) : (
          data.items.map((r) => (
            <article key={r.id} className={styles.card}>
              <div className={styles.cardHeader}>
                <h2 className={styles.cardTitle}>
                  {r.targetType === "PET"
                    ? `${en ? "Pet listing" : "毛孩刊登"}：${
                        r.targetPet ? display(r.targetPet.name, en) : r.targetPetId
                      }`
                    : `${en ? "Member" : "會員"}：${
                        r.targetUser
                          ? accountName(r.targetUser.id, r.targetUser.name, en)
                          : r.targetUserId
                      }`}
                </h2>
                <div className={styles.badgeRow}>
                  <span className={styles.badgeMuted}>{r.category}</span>
                  <span
                    className={
                      r.status === "OPEN"
                        ? styles.badgeWarn
                        : r.status === "RESOLVED"
                          ? styles.badgeOk
                          : styles.badgeMuted
                    }
                  >
                    {r.status}
                  </span>
                </div>
              </div>
              <div className={styles.metaRow}>
                <span>ID: {r.id}</span>
                <span>
                  {en ? "Reporter: " : "檢舉人："}
                  {accountName(r.reporter.id, r.reporter.name, en)}
                </span>
                <span>
                  {en ? "Filed: " : "檢舉時間："}
                  {formatDate(r.createdAt, en)}
                </span>
              </div>
              <p>{r.reason}</p>
              {r.status !== "OPEN" ? (
                <p className={styles.metaRow}>
                  <strong>
                    {en ? "Resolution note: " : "審理理由："}
                  </strong>
                  {r.resolutionNote || "—"} ({formatDate(r.reviewedAt, en)})
                </p>
              ) : (
                <form action={reviewReportAction} className={styles.actionForm}>
                  <input type="hidden" name="reportId" value={r.id} />
                  <label className={styles.field}>
                    {en ? "Decision" : "裁處結果"}
                    <select name="decision" defaultValue="RESOLVED">
                      <option value="RESOLVED">
                        {en ? "Resolve (handled)" : "標記為已處理"}
                      </option>
                      <option value="DISMISSED">
                        {en ? "Dismiss report" : "駁回檢舉"}
                      </option>
                    </select>
                  </label>
                  <label className={styles.field}>
                    {en ? "Resolution reason (required)" : "審理理由（必填）"}
                    <textarea
                      name="resolutionNote"
                      required
                      minLength={3}
                      maxLength={400}
                    />
                  </label>
                  <label className={styles.confirmLabel}>
                    <input type="checkbox" name="confirm" required />
                    {en
                      ? "Confirm closing this report with the recorded reason"
                      : "確認依上述理由結案並寫入稽核紀錄"}
                  </label>
                  <div className={styles.actionsRow}>
                    <button type="submit" className={styles.button}>
                      {en ? "Submit review" : "送出審理結果"}
                    </button>
                  </div>
                </form>
              )}
            </article>
          ))
        )}
      </div>

      <Pagination
        en={en}
        page={data.page}
        pages={data.pages}
        total={data.total}
        href={(p) =>
          buildUrl("reports", { status, targetType, page: String(p) })
        }
      />
    </div>
  );
}

async function AnnouncementsTab({ en }: { en: boolean }) {
  const rows = await listAnnouncements();
  return (
    <div>
      <article className={styles.card} style={{ marginBottom: 18 }}>
        <h2 className={styles.cardTitle}>
          {en ? "Publish site announcement" : "發布全站公告 / 維護通知"}
        </h2>
        <p className={styles.subtitle}>
          {en
            ? "Displayed as plain text across all pages. HTML tags are never rendered."
            : "發布後將顯示於前台頁首，一律以純文字輸出，不渲染任何 HTML。"}
        </p>
        <form action={publishAnnouncementAction} className={styles.actionForm}>
          <div className={styles.inlineGrid}>
            <label className={styles.field}>
              {en ? "Title (Traditional Chinese)" : "中文標題"}
              <input name="titleZh" required minLength={2} maxLength={120} />
            </label>
            <label className={styles.field}>
              {en ? "Title (English)" : "英文標題"}
              <input name="titleEn" required minLength={2} maxLength={120} />
            </label>
            <label className={styles.field}>
              {en ? "Severity" : "類型"}
              <select name="severity" defaultValue="INFO">
                {ANNOUNCEMENT_SEVERITIES.map((sev) => (
                  <option key={sev} value={sev}>
                    {sev}
                  </option>
                ))}
              </select>
            </label>
          </div>
          <label className={styles.field}>
            {en ? "Body (Traditional Chinese)" : "中文內容（純文字）"}
            <textarea name="bodyZh" required minLength={4} maxLength={600} />
          </label>
          <label className={styles.field}>
            {en ? "Body (English)" : "英文內容（純文字）"}
            <textarea name="bodyEn" required minLength={4} maxLength={600} />
          </label>
          <div className={styles.actionsRow}>
            <button type="submit" className={styles.button}>
              {en ? "Publish announcement" : "發布公告"}
            </button>
          </div>
        </form>
      </article>

      <div className={styles.cardList}>
        {rows.length === 0 ? (
          <p className={styles.empty}>
            {en ? "No announcements yet." : "目前尚未發布任何公告。"}
          </p>
        ) : (
          rows.map((a) => (
            <article key={a.id} className={styles.card}>
              <div className={styles.cardHeader}>
                <h2 className={styles.cardTitle}>
                  {en ? a.titleEn : a.titleZh}
                </h2>
                <div className={styles.badgeRow}>
                  <span className={styles.badgeMuted}>{a.severity}</span>
                  {a.active ? (
                    <span className={styles.badgeOk}>
                      {en ? "Active" : "發布中"}
                    </span>
                  ) : (
                    <span className={styles.badgeMuted}>
                      {en ? "Unpublished" : "已撤下"}
                    </span>
                  )}
                </div>
              </div>
              <p>{en ? a.bodyEn : a.bodyZh}</p>
              <div className={styles.metaRow}>
                <span>
                  {en ? "Published: " : "發布時間："}
                  {formatDate(a.publishedAt, en)}
                </span>
                {a.unpublishedAt && (
                  <span>
                    {en ? "Unpublished: " : "撤下時間："}
                    {formatDate(a.unpublishedAt, en)}
                  </span>
                )}
              </div>
              {a.active && (
                <form
                  action={unpublishAnnouncementAction}
                  className={styles.actionForm}
                >
                  <input type="hidden" name="announcementId" value={a.id} />
                  <label className={styles.field}>
                    {en ? "Unpublish reason (required)" : "撤下原因（必填）"}
                    <input
                      name="reason"
                      required
                      minLength={2}
                      maxLength={300}
                    />
                  </label>
                  <label className={styles.confirmLabel}>
                    <input type="checkbox" name="confirm" required />
                    {en
                      ? "Confirm removing this announcement from the site"
                      : "確認自前台撤下此則公告"}
                  </label>
                  <div className={styles.actionsRow}>
                    <button type="submit" className={styles.buttonDanger}>
                      {en ? "Unpublish" : "撤下公告"}
                    </button>
                  </div>
                </form>
              )}
            </article>
          ))
        )}
      </div>
    </div>
  );
}

async function HealthTab({ en }: { en: boolean }) {
  const health = await getPlatformHealth();
  const statusBadge =
    health.serviceStatus === "ok"
      ? styles.badgeOk
      : health.serviceStatus === "degraded"
        ? styles.badgeWarn
        : styles.badgeDanger;

  return (
    <div>
      <div className={styles.readOnlyNotice} role="note">
        {en
          ? "Live read-only diagnostics. No files or records are created, modified, or deleted during probes, and no paths or secret values are exposed."
          : "即時唯讀健康探測：探測過程不新增、不修改、不刪除任何資料或檔案，亦不洩漏檔案路徑與環境敏感值。"}
      </div>

      <div className={styles.kpiGrid}>
        <article className={styles.kpiCard}>
          <span className={styles.kpiLabel}>
            {en ? "Service status" : "服務狀態"}
          </span>
          <strong className={styles.kpiValue}>
            <span className={statusBadge}>
              {health.serviceStatus.toUpperCase()}
            </span>
          </strong>
          <span className={styles.kpiMeta}>
            {en ? "Checked at: " : "探測時間："}
            {formatDate(new Date(health.checkedAt), en)}
          </span>
        </article>

        <article className={styles.kpiCard}>
          <span className={styles.kpiLabel}>
            {en ? "Process uptime" : "服務運行時間"}
          </span>
          <strong className={styles.kpiValue}>
            {formatUptime(health.uptimeSeconds, en)}
          </strong>
          <span className={styles.kpiMeta}>
            {en ? `${health.uptimeSeconds} seconds` : `累計 ${health.uptimeSeconds} 秒`}
          </span>
        </article>

        <article className={styles.kpiCard}>
          <span className={styles.kpiLabel}>
            {en ? "Database (read-only)" : "資料庫（唯讀查詢）"}
          </span>
          <strong className={styles.kpiValue}>
            <span
              className={
                health.database.status === "ok"
                  ? styles.badgeOk
                  : styles.badgeDanger
              }
            >
              {health.database.status === "ok"
                ? en
                  ? "REACHABLE"
                  : "連線正常"
                : en
                  ? "ERROR"
                  : "異常降級"}
            </span>
          </strong>
          <span className={styles.kpiMeta}>
            {en ? "Latency: " : "查詢延遲："}
            {health.database.latencyMs} ms · {health.database.detailCode}
          </span>
        </article>

        <article className={styles.kpiCard}>
          <span className={styles.kpiLabel}>
            {en ? "Attachment storage" : "附件儲存探測"}
          </span>
          <div className={styles.badgeRow} style={{ marginTop: 6 }}>
            <span className={styles.badgeMuted}>
              {health.storage.provider.toUpperCase()}
            </span>
            <span
              className={
                health.storage.configured ? styles.badgeOk : styles.badgeDanger
              }
            >
              {health.storage.configured
                ? en
                  ? "Configured"
                  : "設定完成"
                : en
                  ? "Not configured"
                  : "未設定"}
            </span>
            <span
              className={
                health.storage.readable ? styles.badgeOk : styles.badgeWarn
              }
            >
              {health.storage.readable
                ? en
                  ? "Readable"
                  : "可讀取"
                : en
                  ? "Unavailable"
                  : "不可讀"}
            </span>
          </div>
          <span className={styles.kpiMeta}>
            {en ? "Latency: " : "探測延遲："}
            {health.storage.latencyMs} ms · {health.storage.detailCode}
          </span>
        </article>
      </div>
    </div>
  );
}

function Pagination({
  en,
  page,
  pages,
  total,
  href,
}: {
  en: boolean;
  page: number;
  pages: number;
  total: number;
  href: (page: number) => string;
}) {
  return (
    <nav
      aria-label={en ? "Pagination" : "分頁導覽"}
      className={styles.pagination}
    >
      <span>
        {en
          ? `Page ${page} of ${pages} (${total} total)`
          : `第 ${page} / ${pages} 頁（共 ${total} 筆）`}
      </span>
      <div className={styles.pageLinks}>
        {page > 1 && (
          <Link href={href(page - 1)} className={styles.pageLink}>
            {en ? "Previous" : "上一頁"}
          </Link>
        )}
        {page < pages && (
          <Link href={href(page + 1)} className={styles.pageLink}>
            {en ? "Next" : "下一頁"}
          </Link>
        )}
      </div>
    </nav>
  );
}

export const generateMetadata = pageTitle(
  "平台營運控制台",
  "Platform Operations Console",
);
