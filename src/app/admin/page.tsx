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
export default async function Admin() {
  const localize = await recordLabel();
  await admin();
  const { m, locale } = await shelterLabels();
  const qText = (s: string) =>
    locale === "en" ? (quiz as Record<string, string>)[s] || s : s;
  const [tasks, qs, logs, flags, shelters, users] = await Promise.all([
    db.task.findMany(),
    db.quizQuestion.findMany(),
    db.auditLog.findMany({ take: 40, orderBy: { createdAt: "desc" } }),
    db.featureFlag.findMany(),
    db.shelter.findMany(),
    db.user.findMany({
      where: {
        role: { not: "ADMIN" },
        email: { not: { endsWith: ".invalid" } },
      },
      take: 400,
      select: { id: true, name: true },
    }),
  ]);
  return (
    <section className="pm-panel">
      <Link href="/me">{m.back}</Link>
      <h1>{m.admin}</h1>
      <Link href="/admin/rehoming">
        {locale === "en" ? "Review rehoming requests" : "審核會員送養申請"}
      </Link>
      <h2>{m.tasks}</h2>
      {tasks.map((t) => (
        <form key={t.id} action={configure} className="pm-task">
          <input type="hidden" name="kind" value="task" />
          <input type="hidden" name="id" value={t.id} />
          <label>
            {locale === "en"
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
      <h2>{m.staff}</h2>
      <form action={configure}>
        <input type="hidden" name="kind" value="staff" />
        <label>
          {m.user}
          <select name="id">
            {users.map((v) => (
              <option key={v.id} value={v.id}>
                {accountName(v.id, v.name, locale === "en")}
              </option>
            ))}
          </select>
        </label>
        <label>
          {m.shelter}
          <select name="shelterId">
            {shelters.map((s) => (
              <option key={s.id} value={s.id}>
                {localize(s.name)}
              </option>
            ))}
          </select>
        </label>
        <button>{m.assign}</button>
      </form>
      <h2>{m.flags}</h2>
      <form action={configure}>
        <input type="hidden" value="flag" name="kind" />
        <input type="hidden" name="id" value="SPONSOR_REDEMPTION_ENABLED" />
        <label>
          <input
            type="checkbox"
            name="active"
            defaultChecked={
              flags.find((f) => f.key === "SPONSOR_REDEMPTION_ENABLED")
                ?.value === "true"
            }
          />
          {m.enable}
        </label>
        <button>{m.save}</button>
      </form>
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
