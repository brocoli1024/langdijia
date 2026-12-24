import {
  rehomeFollowupStatusLabel,
  rehomeFollowupWellbeingLabel,
  summarizeRehomeFollowups,
  type RehomeFollowupItem,
} from "@/lib/rehoming";

export function FollowupStatusList({
  items,
  en,
}: {
  items: readonly RehomeFollowupItem[];
  en: boolean;
}) {
  const t = (zh: string, english: string) => (en ? english : zh);
  const summary = summarizeRehomeFollowups(items);
  const formatDate = new Intl.DateTimeFormat(en ? "en" : "zh-TW", {
    dateStyle: "medium",
    timeStyle: "short",
    timeZone: "Asia/Taipei",
  });

  if (!summary.length) {
    return (
      <p className="followup-track-empty">
        {t(
          "此已交接案件目前尚未建立回報期數。",
          "No follow-up check-ins are scheduled for this handed-off case yet.",
        )}
      </p>
    );
  }

  return (
    <div className="followup-track">
      <h4>
        {t("領養後回報追蹤（僅顯示狀態，不含個資與私密備註）", "Follow-up tracking (status only; no personal data or private notes)")}
      </h4>
      <ul className="followup-track-list">
        {summary.map((item) => (
          <li key={item.id} className="followup-track-item">
            <div className="followup-track-head">
              <strong>
                {t(`第 ${item.sequence} 期回報`, `Check-in ${item.sequence}`)}
              </strong>
              <span
                className={
                  "followup-track-badge status-" + item.status.toLowerCase()
                }
              >
                {rehomeFollowupStatusLabel(item.status, en)}
              </span>
            </div>
            <dl className="followup-track-meta">
              <div>
                <dt>{t("到期日", "Due date")}</dt>
                <dd>
                  <time dateTime={item.dueAtIso}>
                    {formatDate.format(new Date(item.dueAtIso))}
                  </time>
                </dd>
              </div>
              <div>
                <dt>{t("繳交時間", "Submitted")}</dt>
                <dd>
                  {item.submittedAtIso ? (
                    <time dateTime={item.submittedAtIso}>
                      {formatDate.format(new Date(item.submittedAtIso))}
                    </time>
                  ) : (
                    t("尚未繳交", "Not yet submitted")
                  )}
                </dd>
              </div>
              <div>
                <dt>{t("近況", "Wellbeing")}</dt>
                <dd>{rehomeFollowupWellbeingLabel(item.wellbeing, en)}</dd>
              </div>
              <div>
                <dt>{t("確認狀態", "Confirmation")}</dt>
                <dd>
                  {item.acknowledgedAtIso ? (
                    <>
                      {t("已確認", "Confirmed")} ·{" "}
                      <time dateTime={item.acknowledgedAtIso}>
                        {formatDate.format(new Date(item.acknowledgedAtIso))}
                      </time>
                    </>
                  ) : item.submittedAtIso ? (
                    t("待收容所確認", "Awaiting confirmation")
                  ) : (
                    "—"
                  )}
                </dd>
              </div>
            </dl>
          </li>
        ))}
      </ul>
    </div>
  );
}
