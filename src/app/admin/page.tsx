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

const PENDING_CASE_STATUSES = [
  "SUBMITTED",
  "IN_REVIEW",
  "HOME_VISIT",
  "NEED_INFO",
];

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
  const [tasks, qs, logs, shelters, users, pendingCases] = await Promise.all([
    db.task.findMany(),
    db.quizQuestion.findMany(),
    db.auditLog.findMany({ take: 40, orderBy: { createdAt: "desc" } }),
    db.shelter.findMany({
      where: {
        ...organizationFilter,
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
        status: { in: PENDING_CASE_STATUSES },
        pet: {
          listing: { is: null },
          shelter: {
            staff: { none: { role: "SHELTER_STAFF" } },
            grants: { none: { user: { role: "SHELTER_STAFF" } } },
          },
        },
      },
      select: { pet: { select: { shelterId: true } } },
    }),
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
      <Link href="/admin/rehoming">
        {en ? "Review rehoming requests" : "審核會員送養申請"}
      </Link>
      <h2>{m.tasks}</h2>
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
      <details>
        <summary>{m.quiz}</summary>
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
      </details>
      <section id="staff" className="scroll-mt-24">
        <h2>{m.staff}</h2>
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
              <option value="">{en ? "Select a user" : "請選擇使用者"}</option>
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
      </section>

      <h2>{m.audit}</h2>
      {logs.map((l) => (
        <p key={l.id}>
          {l.createdAt.toLocaleString(locale, { timeZone: "Asia/Taipei" })} ·{" "}
          {l.entity} · {l.action}
        </p>
      ))}
    </section>
  );
}

export const generateMetadata = pageTitle("管理後台", "Administration");
