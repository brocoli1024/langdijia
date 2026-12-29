import {
  HANDOFF_LOCATION_MAX,
  HANDOFF_MESSAGE_MAX,
  canConfirmHandoffTime,
  formatTaipeiDateTime,
  handoffFeedbackText,
  isHandoffErrorCode,
  utcIsoToTaipeiLocal,
  type HandoffPlan,
  type HandoffRole,
} from "@/lib/handoff";
import {
  confirmMemberHandoffAction,
  postHandoffMessage,
  updateHandoffSchedule,
} from "./handoff-actions";
import "./handoff.css";

export function HandoffPanel({
  applicationId,
  revision,
  role,
  plan,
  readOnly,
  returnTo,
  feedback,
  en,
  nowMs,
}: {
  applicationId: string;
  revision: number;
  role: HandoffRole;
  plan: HandoffPlan;
  readOnly: boolean;
  returnTo: string;
  feedback?: string;
  en: boolean;
  nowMs: number;
}) {
  const t = (zh: string, english: string) => (en ? english : zh);
  const effectiveFeedback =
    readOnly && (feedback === "confirmed" || feedback === "schedule_saved")
      ? "completed"
      : feedback;
  const feedbackMessage = handoffFeedbackText(effectiveFeedback, en);
  const isError = isHandoffErrorCode(effectiveFeedback);
  const schedule = plan.schedule;
  const timeReached = canConfirmHandoffTime(schedule, new Date(nowMs));
  const mineConfirmedAt =
    role === "rehomer"
      ? plan.confirmations.rehomerConfirmedAt
      : plan.confirmations.adopterConfirmedAt;
  const canConfirm = !readOnly && Boolean(schedule) && timeReached && !mineConfirmedAt;
  const defaultLocal = utcIsoToTaipeiLocal(schedule?.scheduledAt);

  return (
    <section
      className="handoff-box"
      id={`handoff-${applicationId}`}
      aria-labelledby={`handoff-title-${applicationId}`}
    >
      <h3 id={`handoff-title-${applicationId}`}>
        {readOnly
          ? t("交接紀錄", "Handoff record")
          : t("交接聯繫與確認", "Handoff coordination")}
      </h3>

      {feedbackMessage && (
        <p
          className={`handoff-feedback${isError ? " is-error" : ""}`}
          role={isError ? "alert" : "status"}
        >
          {feedbackMessage}
        </p>
      )}

      <div className="handoff-grid">
        <div className="handoff-section">
          <h4>{t("交接時間與地點（台北時間）", "Handoff schedule (Taipei time)")}</h4>
          {schedule ? (
            <dl className="handoff-meta">
              <div>
                <dt>{t("預約時間", "Scheduled time")}</dt>
                <dd>
                  <time dateTime={schedule.scheduledAt}>
                    {formatTaipeiDateTime(schedule.scheduledAt, en)}
                  </time>
                </dd>
              </div>
              <div>
                <dt>{t("交接地點", "Location")}</dt>
                <dd>{schedule.location}</dd>
              </div>
            </dl>
          ) : (
            <p className="handoff-empty">
              {role === "rehomer"
                ? t(
                    "尚未設定交接時間與地點。請先預約後再進行交接確認。",
                    "No schedule set yet. Schedule the handoff before confirming.",
                  )
                : t(
                    "送養人尚未安排交接時間與地點，可先留言聯繫。",
                    "Waiting for the rehoming member to schedule the handoff. You can leave a message below.",
                  )}
            </p>
          )}

          {!readOnly && role === "rehomer" && (
            <form className="handoff-form" action={updateHandoffSchedule}>
              <input type="hidden" name="id" value={applicationId} />
              <input type="hidden" name="revision" value={revision} />
              <input type="hidden" name="returnTo" value={returnTo} />
              <label>
                {t("交接日期與時間（台北時間）", "Date and time (Taipei time)")}
                <input
                  type="datetime-local"
                  name="scheduledAt"
                  required
                  defaultValue={defaultLocal}
                />
              </label>
              <label>
                {t("交接地點（僅雙方可見，加密儲存）", "Location (encrypted, visible only to both parties)")}
                <input
                  type="text"
                  name="location"
                  required
                  maxLength={HANDOFF_LOCATION_MAX}
                  defaultValue={schedule?.location ?? ""}
                  placeholder={t("例：捷運站出口或約定地點", "e.g., agreed meeting spot")}
                />
              </label>
              <button type="submit">
                {schedule
                  ? t("更新交接時間地點", "Update schedule")
                  : t("安排交接時間地點", "Set schedule")}
              </button>
              {schedule && (
                <p className="handoff-hint">
                  {t(
                    "改約後會清除雙方確認狀態，需於新時間重新確認。",
                    "Rescheduling clears both confirmations until the new time.",
                  )}
                </p>
              )}
            </form>
          )}
        </div>

        <div className="handoff-section">
          <h4>{t("雙方交接確認", "Handoff confirmations")}</h4>
          <ul className="handoff-confirm-list">
            <li>
              <span
                className={`handoff-badge${plan.confirmations.rehomerConfirmedAt ? " is-done" : ""}`}
              >
                {plan.confirmations.rehomerConfirmedAt
                  ? `${t("送養人已確認", "Rehomer confirmed")} · ${formatTaipeiDateTime(plan.confirmations.rehomerConfirmedAt, en)}`
                  : t("送養人尚未確認", "Rehomer pending")}
              </span>
            </li>
            <li>
              <span
                className={`handoff-badge${plan.confirmations.adopterConfirmedAt ? " is-done" : ""}`}
              >
                {plan.confirmations.adopterConfirmedAt
                  ? `${t("領養人已確認", "Adopter confirmed")} · ${formatTaipeiDateTime(plan.confirmations.adopterConfirmedAt, en)}`
                  : t("領養人尚未確認", "Adopter pending")}
              </span>
            </li>
          </ul>

          {!readOnly && (
            <>
              {!schedule ? (
                <p className="handoff-hint">
                  {t(
                    "需先完成交接預約，才可確認交接完成。",
                    "A handoff schedule is required before confirmation.",
                  )}
                </p>
              ) : !timeReached ? (
                <p className="handoff-hint">
                  {t(
                    "尚未到達預約的交接時間，時間到了之後雙方才可各自確認。",
                    "Confirmation opens once the scheduled handoff time has arrived.",
                  )}
                </p>
              ) : mineConfirmedAt ? (
                <p className="handoff-hint">
                  {t(
                    "你已完成確認，待對方確認後系統會自動啟動近況追蹤。",
                    "You have confirmed. Check-ins start once the other party confirms.",
                  )}
                </p>
              ) : null}

              {!mineConfirmedAt && (
                <form
                  className="handoff-form"
                  action={confirmMemberHandoffAction}
                >
                  <input type="hidden" name="id" value={applicationId} />
                  <input type="hidden" name="revision" value={revision} />
                  <input type="hidden" name="returnTo" value={returnTo} />
                  <button type="submit" disabled={!canConfirm}>
                    {t("確認已完成實際交接", "Confirm handoff completed")}
                  </button>
                </form>
              )}
            </>
          )}
        </div>

        <div className="handoff-section">
          <h4>{t("雙方聯絡訊息（加密保存，僅雙方可見）", "Messages (encrypted, visible only to both parties)")}</h4>
          {plan.messages.length ? (
            <ul className="handoff-messages">
              {plan.messages.map((m) => {
                const isSelf = m.role === role;
                return (
                  <li
                    key={m.id}
                    className={`handoff-message${isSelf ? " is-self" : ""}`}
                  >
                    <div className="handoff-message-head">
                      <strong>
                        {isSelf
                          ? t("你", "You")
                          : m.role === "rehomer"
                            ? t("送養人", "Rehoming member")
                            : t("領養人", "Adopter")}
                      </strong>
                      <time dateTime={m.sentAt}>
                        {formatTaipeiDateTime(m.sentAt, en)}
                      </time>
                    </div>
                    <p className="handoff-message-body">{m.body}</p>
                  </li>
                );
              })}
            </ul>
          ) : (
            <p className="handoff-empty">
              {t("目前尚無交接留言。", "No handoff messages yet.")}
            </p>
          )}

          {!readOnly && (
            <form className="handoff-form" action={postHandoffMessage}>
              <input type="hidden" name="id" value={applicationId} />
              <input type="hidden" name="revision" value={revision} />
              <input type="hidden" name="returnTo" value={returnTo} />
              <label>
                {t("留訊息給對方", "Leave a message")}
                <textarea
                  name="message"
                  required
                  maxLength={HANDOFF_MESSAGE_MAX}
                  placeholder={t(
                    "例如聯絡方式、攜帶外出籠提醒或抵達時間",
                    "e.g., arrival time, carrier reminder, or meeting details",
                  )}
                />
              </label>
              <button type="submit">{t("送出訊息", "Send message")}</button>
            </form>
          )}
        </div>
      </div>
    </section>
  );
}
