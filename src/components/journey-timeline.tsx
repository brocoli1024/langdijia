import { ensureOwnerJourney } from "@/server/journeys";
import { carePlan } from "@/server/journey-plan";
import { JourneyCheck } from "@/features/journey/JourneyCheck";
import "@/features/journey/timeline.css";

export async function JourneyTimeline({
  applicationId,
  userId,
  en,
}: {
  applicationId: string;
  userId: string;
  en: boolean;
}) {
  const journey = await ensureOwnerJourney(applicationId, userId);
  if (!journey) return null;
  const records = new Map(journey.tasks.map((task) => [task.key, task]));
  const plan = carePlan(journey, journey.handoffAt);
  const stages = [...new Set(plan.map((task) => task.milestone))];
  const completed = plan.filter(
    (task) => records.get(task.key)?.completedAt,
  ).length;
  const date = new Intl.DateTimeFormat(en ? "en" : "zh-TW", {
    year: "numeric",
    month: "short",
    day: "numeric",
    timeZone: "Asia/Taipei",
  });
  return (
    <section className="flow-panel care-timeline">
      <h2>{en ? "Care timeline" : "照護時間軸"}</h2>
      <p>
        {en
          ? `${completed} of ${plan.length} tasks completed`
          : `已完成 ${completed} / ${plan.length} 項照護待辦`}
      </p>
      <progress
        value={completed}
        max={plan.length}
        aria-label={en ? "Care progress" : "照護進度"}
      />
      <ol>
        {stages.map((stage) => {
          const tasks = plan.filter((task) => task.milestone === stage);
          const first = tasks[0];
          return (
            <li key={stage}>
              <h3>{first.label[en ? 1 : 0]}</h3>
              <time dateTime={first.dueAt.toISOString()}>
                {date.format(first.dueAt)}
              </time>
              {tasks.map((task) => {
                const record = records.get(task.key);
                return (
                  record && (
                    <JourneyCheck
                      key={record.id}
                      id={record.id}
                      done={!!record.completedAt}
                      label={en ? task.en : task.zh}
                      en={en}
                    />
                  )
                );
              })}
            </li>
          );
        })}
      </ol>
    </section>
  );
}
