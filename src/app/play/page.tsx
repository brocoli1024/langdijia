import { Recipient } from "./Recipient";
import { petPhotos } from "@/lib/pet-photos";
import { recordLabel } from "@/server/recordLabel";
import notes from "../../../messages/quiz-notes.json";
import { pageTitle } from "@/server/pageTitle";
import { playLabels } from "@/features/play/labels";
import quiz from "../../../messages/quiz.en.json";
import { readGuide, guideSlugs } from "@/features/guides/articles";
import Link from "next/link";
import { requireUser } from "@/server/session";
import { db } from "@/server/db";
import { claim, board } from "./actions";
import { dayKey, dayStart, streak } from "@/lib/points";
import { dailyQuestions } from "@/server/points";
export default async function Play({
  searchParams,
}: {
  searchParams: Promise<{
    petId?: string;
    result?: string;
    quiz?: string;
    guide?: string;
  }>;
}) {
  const localize = await recordLabel();
  const { m, locale } = await playLabels();
  const questionText = (value: string) =>
    locale === "en" ? quiz[value as keyof typeof quiz] || value : value;
  const u = await requireUser(),
    q = await searchParams,
    day = dayKey();
  const [
    pets,
    tasks,
    last,
    questions,
    logs,
    completed,
    earned,
    badges,
    leaders,
    lastLike,
  ] = await Promise.all([
    db.pet.findMany({
      where: {
        status: "AVAILABLE",
        moderationStatus: "VISIBLE",
        shelter: { disabledAt: null },
      },
      select: {
        id: true,
        name: true,
        photoUrls: true,
        breed: true,
        shelter: { select: { city: true } },
      },
      orderBy: { id: "asc" },
    }),
    db.task.findMany({ where: { active: true } }),
    db.favorite.findFirst({
      where: { userId: u.id },
      orderBy: { createdAt: "desc" },
    }),
    db.quizQuestion.findMany({ orderBy: { id: "asc" } }),
    db.auditLog.findMany({
      where: { actorId: u.id, action: { in: ["read_guide", "share_pet"] } },
      orderBy: { createdAt: "desc" },
      take: 60,
    }),
    db.taskCompletion.findMany({
      where: { userId: u.id },
      include: { task: true },
    }),
    db.pointLedger.aggregate({
      where: { userId: u.id, createdAt: { gte: dayStart() } },
      _sum: { delta: true },
    }),
    db.userBadge.findMany({
      where: { userId: u.id },
      include: { badge: true },
    }),
    db.pointLedger.groupBy({
      by: ["userId"],
      where: {
        createdAt: {
          gte: new Date(
            dayStart().getTime() -
              ((new Date(day).getUTCDay() + 6) % 7) * 86400000,
          ),
        },
        user: { leaderboardOptIn: true },
      },
      _sum: { delta: true },
      orderBy: { _sum: { delta: "desc" } },
      take: 10,
    }),
    db.swipeEvent.findFirst({
      where: {
        userId: u.id,
        action: { in: ["LIKE", "SUPERLIKE"] },
        undo: null,
        pet: {
          status: "AVAILABLE",
          moderationStatus: "VISIBLE",
          shelter: { disabledAt: null },
        },
      },
      orderBy: { createdAt: "desc" },
      select: { createdAt: true, petId: true },
    }),
  ]);
  const guideTitles = new Map(
    await Promise.all(
      [
        ...new Set(
          logs
            .filter(
              (l) =>
                l.action === "read_guide" && guideSlugs.includes(l.entityId),
            )
            .map((l) => l.entityId),
        ),
      ].map(async (id) => [id, (await readGuide(id, locale))?.title] as const),
    ),
  );
  const suggested =
    lastLike && (!last || lastLike.createdAt > last.createdAt)
      ? lastLike.petId
      : last?.petId;
  const petId =
    q.petId !== undefined
      ? pets.find((p) => p.id === q.petId)?.id
      : (pets.find((p) => p.id === suggested)?.id ?? pets[0]?.id);
  const names = await db.user.findMany({
    where: { id: { in: leaders.flatMap((l) => (l.userId ? [l.userId] : [])) } },
    select: { id: true, nickname: true },
  });
  const days = completed
    .filter((c) => c.task.key === "daily_checkin")
    .map((c) => c.dayKey);
  const notices: Record<string, string> = m.notices;
  return (
    <section className="pm-panel">
      <h1>{m.title}</h1>
      <p>
        {m.virtual} · {m.contribution} {earned._sum.delta || 0} {m.points} ·{" "}
        {m.streak} {streak(days, day)} {m.days}
      </p>
      <ol className="pm-calendar" aria-label={m.calendar}>
        {Array.from({ length: 7 }, (_, i) =>
          new Date(Date.parse(day) - (6 - i) * 86400000)
            .toISOString()
            .slice(0, 10),
        ).map((date) => (
          <li key={date}>
            <time dateTime={date}>{date.slice(5)}</time>
            <span aria-label={days.includes(date) ? m.checked : m.unchecked}>
              {days.includes(date) ? "✓" : "—"}
            </span>
          </li>
        ))}
      </ol>
      {q.result && <p role="status">{notices[q.result]}</p>}
      {!petId && (
        <p role="alert">
          {pets.length
            ? locale === "en"
              ? "Only pets available for adoption can receive points. Choose another pet to continue."
              : "應援積分僅限待領養毛孩。原指定對象目前無法接受積分，請重新選擇。"
            : locale === "en"
              ? "No pets are currently available to receive points."
              : "目前沒有可接受積分的待領養毛孩。"}
        </p>
      )}
      {pets.length > 0 && (
        <Recipient
          key={petId ?? "choose"}
          current={petId}
          label={m.choose}
          en={locale === "en"}
          pets={pets.map((p) => ({
            id: p.id,
            name: localize(p.name),
            detail: localize(p.breed) + " · " + localize(p.shelter.city),
            photo: petPhotos(p.photoUrls)[0],
          }))}
        />
      )}
      {petId && (
        <>
          <h2>{m.games}</h2>
          <nav className="pm-links">
            {[
              ["catch", m.gameNames[0]],
              ["memory-3", m.gameNames[1]],
              ["memory-5", m.gameNames[2]],
              ["memory-8", m.gameNames[3]],
            ].map(([k, title]) => (
              <Link key={k} href={"/play/games/" + k + "?petId=" + petId}>
                {title} →
              </Link>
            ))}
          </nav>
          <h2>{m.tasks}</h2>
          {tasks.map((task) => {
            const hidden = (
              <>
                <input type="hidden" name="key" value={task.key} />
                <input type="hidden" name="petId" value={petId} />
              </>
            );
            return (
              <article id={task.key} key={task.id} className="pm-task">
                <h3>
                  {locale === "en"
                    ? m.taskNames[task.key as keyof typeof m.taskNames] ||
                      task.title
                    : task.title}{" "}
                  <small>
                    +{task.rewardPoints} {m.points}
                  </small>
                </h3>
                {task.key === "read_guide" && (
                  <Link href="/guides">
                    {locale === "en" ? "Read a guide" : "前往閱讀領養指南"}
                  </Link>
                )}
                {task.key === "care_quiz" ? (
                  dailyQuestions(questions, day).map((question) =>
                    completed.some(
                      (c) =>
                        c.idempotencyKey ===
                        u.id + ":care_quiz:" + day + ":" + question.id,
                    ) ? (
                      <div
                        key={question.id}
                        id={"quiz-" + question.id}
                        className="task-feedback"
                      >
                        <strong>{questionText(question.question)}</strong>
                        <p role="status">
                          {q.quiz === question.id && q.result
                            ? notices[q.result]
                            : locale === "en"
                              ? "Answered today"
                              : "今日已作答"}
                        </p>
                        <b>
                          {locale === "en" ? "Correct answer" : "正解"} ·{" "}
                          {questionText(
                            JSON.parse(question.options)[question.answerIndex],
                          )}
                        </b>
                        <p>
                          {locale === "en" ? "Explanation" : "解析"} ·{" "}
                          {question.explanation.replace(/。$/, "") ===
                          JSON.parse(question.options)[question.answerIndex]
                            ? (notes[question.topic as keyof typeof notes]?.[
                                locale === "en" ? 1 : 0
                              ] ?? questionText(question.explanation))
                            : questionText(question.explanation)}
                        </p>
                      </div>
                    ) : (
                      <form
                        id={"quiz-" + question.id}
                        key={question.id}
                        action={claim}
                      >
                        {hidden}
                        <input
                          type="hidden"
                          name="evidence"
                          value={question.id}
                        />
                        <label>
                          {questionText(question.question)}
                          <select name="answer" required defaultValue="">
                            <option disabled value="">
                              {locale === "en" ? "Select an answer" : "請選擇"}
                            </option>
                            {(JSON.parse(question.options) as string[]).map(
                              (o, i) => (
                                <option value={i} key={o}>
                                  {questionText(o)}
                                </option>
                              ),
                            )}
                          </select>
                        </label>
                        <button>{m.answer}</button>
                      </form>
                    ),
                  )
                ) : (
                  <form action={claim}>
                    {hidden}
                    {["share_pet", "read_guide"].includes(task.key) && (
                      <label>
                        {m.activity}
                        <select
                          name="evidence"
                          defaultValue={
                            task.key === "read_guide" ? q.guide : undefined
                          }
                          required
                        >
                          {Array.from(
                            new Set(
                              logs
                                .filter((l) => l.action === task.key)
                                .map((l) => l.entityId),
                            ),
                          ).map((id) => (
                            <option key={id} value={id}>
                              {task.key === "read_guide"
                                ? guideTitles.get(id) || id
                                : id}
                            </option>
                          ))}
                        </select>
                      </label>
                    )}
                    <button>{m.claim}</button>
                  </form>
                )}
              </article>
            );
          })}
        </>
      )}
      <h2>{m.badges}</h2>
      <p>
        {badges
          .map(
            (b) =>
              m.badgeNames[b.badge.key as keyof typeof m.badgeNames] ||
              b.badge.title,
          )
          .join(" · ") || m.first}
      </p>
      <h2>{m.leaders}</h2>
      <ol>
        {leaders.map((l) => (
          <li key={l.userId}>
            {names.find((n) => n.id === l.userId)?.nickname || m.friend} ·{" "}
            {l._sum.delta} {m.points}
          </li>
        ))}
      </ol>
      <form action={board}>
        <label>
          <input
            type="checkbox"
            name="opt"
            defaultChecked={u.leaderboardOptIn}
          />
          {m.opt}
        </label>
        <label>
          {m.nickname}
          <input
            name="nickname"
            maxLength={40}
            defaultValue={u.nickname || ""}
          />
        </label>
        <button>{m.save}</button>
      </form>
    </section>
  );
}

export const generateMetadata = pageTitle("應援任務", "Support tasks");
