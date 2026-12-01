import { helpItems } from "@/server/journey-help";
import { requireUser } from "@/server/session";
import { requestHelp, replyHelp } from "./help-actions";
import { language } from "@/server/language";

export async function JourneyHelp({
  applicationId,
  status,
}: {
  applicationId?: string;
  status?: string;
}) {
  const t = await language(),
    user = await requireUser(),
    items = await helpItems(user, applicationId);
  return (
    <section className="flow-panel journey-help" id="journey-help">
      <h2>
        {applicationId
          ? t("向收容所求助", "Ask the shelter for help")
          : t("領養人求助", "Adopter help requests")}
      </h2>
      {status && (
        <p role="status">
          {status === "sent"
            ? t("已送出。", "Sent.")
            : t(
                "未送出，請確認內容後重試。",
                "Could not send. Check your message and try again.",
              )}
        </p>
      )}
      {applicationId && (
        <form action={requestHelp}>
          <input type="hidden" name="applicationId" value={applicationId} />
          <label>
            {t("想請收容所協助什麼？", "What would you like help with?")}
            <textarea name="message" maxLength={2000} required rows={3} />
          </label>
          <button>{t("送出求助", "Send request")}</button>
        </form>
      )}
      {!items.length && <p>{t("目前沒有求助紀錄。", "No requests yet.")}</p>}
      {items.map((item) => (
        <section className="help-item" key={item.id}>
          <h3>
            {item.pet} ·{" "}
            {item.closed
              ? t("已結案", "Closed")
              : item.reply
                ? t("已回覆", "Replied")
                : t("待回覆", "Awaiting reply")}
          </h3>
          <p>{item.body}</p>
          {item.reply && (
            <p>
              <strong>{t("收容所回覆", "Shelter reply")}</strong>　{item.reply}
            </p>
          )}
          {!applicationId && !item.closed && (
            <form action={replyHelp}>
              <input type="hidden" name="id" value={item.id} />
              <label>
                {t("給領養人的回覆", "Reply to the adopter")}
                <textarea
                  name="reply"
                  rows={2}
                  maxLength={2000}
                  required={!item.reply}
                />
              </label>
              <label>
                <input type="checkbox" name="close" />{" "}
                {t("標記結案", "Mark as closed")}
              </label>
              <button>{t("儲存回覆", "Save reply")}</button>
            </form>
          )}
        </section>
      ))}
    </section>
  );
}
