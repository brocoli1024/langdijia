import { db } from "@/server/db";
import { currentUser } from "@/server/session";
import { siteLanguage } from "@/components/site-messages";
import { privateHistory } from "@/lib/aftercare/history";
import { AskForm } from "./AskForm";
import { CareAnswer } from "./CareAnswer";
import { deleteCareQuestion } from "./actions";
import "./care.css";

export async function AftercareAsk({
  species,
  helpHref = "/me/followups#journey-list",
  applicationId,
}: {
  species?: string;
  helpHref?: string;
  applicationId?: string;
}) {
  const [{ locale }, user] = await Promise.all([siteLanguage(), currentUser()]);
  const en = locale === "en";
  const [history, journeys] = user
    ? await Promise.all([
        privateHistory(db, user.id),
        db.adoptionJourney.findMany({
          where: { applicationId, application: { userId: user.id } },
          select: { applicationId: true, petName: true },
        }),
      ])
    : [[], []];
  return (
    <section className="care-ask" aria-labelledby="care-ask-title">
      <h2 id="care-ask-title">{en ? "Care questions" : "照護問答"}</h2>
      <p>
        {en
          ? "Look up a question in our care library. For medical concerns, contact a veterinarian."
          : "輸入問題，從照護知識庫找答案。健康狀況需由獸醫評估。"}
      </p>
      <AskForm
        en={en}
        species={species}
        helpHref={helpHref}
        choices={journeys.map((j) => ({
          id: j.applicationId,
          name: j.petName,
        }))}
      />
      {user && (
        <details className="care-history">
          <summary>
            {en ? "My question history" : "我的問答紀錄"}（{history.length}）
          </summary>
          {history.length === 0 ? (
            <p>
              {en
                ? "Your questions will appear here."
                : "查詢過的問題會顯示在這裡。"}
            </p>
          ) : (
            history.map((h) => (
              <div key={h.id} className="care-source">
                <p>{h.question}</p>
                <time dateTime={h.at}>
                  {new Intl.DateTimeFormat(locale, {
                    dateStyle: "medium",
                    timeZone: "Asia/Taipei",
                  }).format(new Date(h.at))}
                </time>
                <CareAnswer result={h.result} en={en} />
                <form action={deleteCareQuestion}>
                  <input type="hidden" name="id" value={h.id} />
                  <button>{en ? "Delete this record" : "刪除這筆紀錄"}</button>
                </form>
              </div>
            ))
          )}
        </details>
      )}
    </section>
  );
}
