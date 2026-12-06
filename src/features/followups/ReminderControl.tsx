import type { FollowupReport } from "@/server/followup-report";
import { remindOwner } from "./actions";
export function ReminderControl({
  row,
  filters,
  now,
  en,
}: {
  row: FollowupReport["rows"][number];
  filters: FollowupReport["filters"];
  now: Date;
  en: boolean;
}) {
  const time = (d: Date) =>
    d.toLocaleString(en ? "en-GB" : "zh-TW", {
      timeZone: "Asia/Taipei",
      hour12: false,
    });
  const next = row.remindedAt && new Date(+row.remindedAt + 86400000);
  return (
    <>
      {row.reminders.length > 0 && (
        <details>
          <summary>
            {en ? "Reminder history" : "提醒紀錄"} ({row.reminders.length})
          </summary>
          <ul>
            {row.reminders.map((v) => (
              <li key={v.id}>
                {time(v.sentAt)} ·{" "}
                {v.source === "manual"
                  ? en
                    ? "Staff"
                    : "手動"
                  : v.source === "scheduled"
                    ? en
                      ? "Automatic"
                      : "自動"
                    : en
                      ? "Previous record"
                      : "舊紀錄"}
                {v.actor ? " · " + v.actor.name : ""}
              </li>
            ))}
          </ul>
        </details>
      )}
      {row.submittedAt ? (
        en ? (
          "Already submitted"
        ) : (
          "已回報"
        )
      ) : !row.hasOwner ? (
        en ? (
          "No linked account"
        ) : (
          "未連結帳號"
        )
      ) : row.dueAt > now ? (
        en ? (
          "Not due yet"
        ) : (
          "尚未到期"
        )
      ) : next && next > now ? (
        <div>
          {en ? "Next reminder available " : "下次可提醒 "}
          {time(next)}
        </div>
      ) : (
        <form action={remindOwner}>
          <input type="hidden" name="id" value={row.id} />
          {Object.entries(filters).map(([key, value]) => (
            <input key={key} type="hidden" name={key} value={value} />
          ))}
          <button type="submit">{en ? "Remind adopter" : "提醒領養人"}</button>
        </form>
      )}
    </>
  );
}
