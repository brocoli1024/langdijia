import { ReportTable } from "./ReportTable";
import { getReport } from "@/server/followup-report";
import { parseFilters } from "@/lib/followup-report";
import { display } from "@/lib/display";
import { JourneyHelp } from "./JourneyHelp";
import { StaffPhotos } from "@/features/photos/PhotoGallery";
import { cache } from "react";
import Link from "next/link";
import { staff } from "@/server/staff";
import { requireUser } from "@/server/session";
import { listFollowups } from "@/server/followups";
import { formLocale } from "@/features/forms/locale";
import { followupLabels } from "./labels";
import { sendUpdate, markReviewed } from "./actions";
import "@/features/forms/forms.css";
import "./followups.css";

const requestTimestamp = cache(() => Date.now());

type Followup = Awaited<ReturnType<typeof listFollowups>>[number];
type Mode = "owner" | "shelter";
type Labels = ReturnType<typeof followupLabels>;

function Report({
  en,
  item,
  mode,
  m,
  date,
  now,
}: {
  en: boolean;
  item: Followup;
  mode: Mode;
  m: Labels;
  date: Intl.DateTimeFormat;
  now: number;
}) {
  const submitted = Boolean(item.submittedAt);
  const canSubmit =
    !submitted && item.dueAt.getTime() <= now && mode === "owner";
  const wellbeing =
    item.wellbeing &&
    m.wellbeingLabels[item.wellbeing as keyof typeof m.wellbeingLabels];
  const titleId = "report-" + item.id;
  function stamp(value: Date) {
    return <time dateTime={value.toISOString()}>{date.format(value)}</time>;
  }
  return (
    <article className="flow-panel followup-card" aria-labelledby={titleId}>
      <header>
        <div>
          <h3 id={titleId}>{display(item.petName, en)}</h3>
          <p>
            {display(item.shelterName, en)} ·{" "}
            {m.checkin.replace("{n}", String(item.sequence))}
          </p>
        </div>
        <span className="followup-status">
          {submitted
            ? item.acknowledgedAt
              ? m.acknowledged
              : m.unread
            : item.dueAt.getTime() > now
              ? m.future
              : canSubmit
                ? m.open
                : m.waiting}
        </span>
      </header>
      <dl className="followup-details">
        <div>
          <dt>{m.due}</dt>
          <dd>{stamp(item.dueAt)}</dd>
        </div>
        {item.submittedAt && (
          <div>
            <dt>{m.submitted}</dt>
            <dd>{stamp(item.submittedAt)}</dd>
          </div>
        )}
        {item.acknowledgedAt && (
          <div>
            <dt>{m.acknowledged}</dt>
            <dd>{stamp(item.acknowledgedAt)}</dd>
          </div>
        )}
        {wellbeing && (
          <div>
            <dt>{m.wellbeing}</dt>
            <dd
              className={
                item.wellbeing === "NEEDS_SUPPORT"
                  ? "followup-contact"
                  : undefined
              }
            >
              {wellbeing}
            </dd>
          </div>
        )}
        {item.diet && (
          <div>
            <dt>{m.diet}</dt>
            <dd>{item.diet}</dd>
          </div>
        )}
        {item.health && (
          <div>
            <dt>{m.health}</dt>
            <dd>{item.health}</dd>
          </div>
        )}
        {item.note && (
          <div>
            <dt>{m.readNote}</dt>
            <dd className="followup-note">{item.note}</dd>
          </div>
        )}
      </dl>
      {canSubmit && (
        <form className="flow-fields followup-form" action={sendUpdate}>
          <input type="hidden" name="id" value={item.id} />
          <label>
            {m.wellbeing}
            <select name="wellbeing" defaultValue="" required>
              <option disabled value="">
                {m.select}
              </option>
              {Object.entries(m.wellbeingLabels).map(([value, label]) => (
                <option key={value} value={value}>
                  {label}
                </option>
              ))}
            </select>
          </label>
          <div>
            <label htmlFor={"note-" + item.id}>{m.note}</label>
            <textarea
              id={"note-" + item.id}
              name="note"
              rows={3}
              maxLength={2000}
              aria-describedby={"hint-" + item.id}
            />
            <small id={"hint-" + item.id}>{m.noteHint}</small>
          </div>
          <label>
            {m.diet}
            <input name="diet" maxLength={500} />
          </label>
          <label>
            {m.health}
            <input name="health" maxLength={500} />
          </label>
          <label>
            <input type="checkbox" name="needsHelp" /> {m.help}
          </label>
          <label>
            <input type="checkbox" name="addPhoto" /> {m.attachOnSave}
          </label>
          <button type="submit">{m.save}</button>
        </form>
      )}
      {mode === "owner" && (
        <Link
          href={"/me/adopted/" + item.petId + "/photos?followup=" + item.id}
        >
          {m.photo}
        </Link>
      )}
      {mode === "shelter" && (
        <div className="followup-links">
          <Link
            href={
              "/shelter/applications/" + encodeURIComponent(item.applicationId)
            }
          >
            {m.application}
          </Link>
          {submitted && !item.acknowledgedAt && (
            <form action={markReviewed}>
              <input type="hidden" name="id" value={item.id} />
              <button type="submit">{m.mark}</button>
            </form>
          )}
        </div>
      )}
    </article>
  );
}

export async function FollowupPage({
  mode,
  result,
  help,
  photoReview,
  month,
  status,
  wellbeing,
}: {
  mode: Mode;
  result?: string;
  help?: string;
  photoReview?: string;
  month?: string;
  status?: string;
  wellbeing?: string;
}) {
  const isStaff = mode === "shelter";
  const user = isStaff ? await staff() : await requireUser();
  const [locale, reports] = await Promise.all([
    formLocale(),
    listFollowups(user, { scope: mode }),
  ]);
  const m = followupLabels(locale);
  const date = new Intl.DateTimeFormat(locale, {
    dateStyle: "medium",
    timeStyle: "short",
    timeZone: "Asia/Taipei",
  });
  const pending = reports.filter((r) => !r.submittedAt);
  const history = reports
    .filter((r) => r.submittedAt)
    .sort((a, b) => Number(b.submittedAt) - Number(a.submittedAt));
  const groups = isStaff
    ? ([
        [m.history, history],
        [m.pending, pending],
      ] as const)
    : ([
        [m.pending, pending],
        [m.history, history],
      ] as const);
  const notice =
    result && Object.hasOwn(m.responses, result)
      ? m.responses[result as keyof typeof m.responses]
      : null;
  const now = requestTimestamp();
  const filters = { month: month === "" ? "all" : month, status, wellbeing };
  let invalid = false;
  if (isStaff) {
    try {
      parseFilters(filters, new Date(now));
    } catch {
      invalid = true;
    }
  }
  const report =
    isStaff && !invalid ? await getReport(user, filters, new Date(now)) : null;
  return (
    <div className="flow-wrap followups">
      <Link href={isStaff ? "/shelter" : "/me/applications"}>
        {isStaff ? m.backStaff : m.backOwner}
      </Link>
      <h1>{isStaff ? m.staff : m.owner}</h1>
      <p>{isStaff ? m.staffIntro : m.ownerIntro}</p>
      {invalid && (
        <p role="alert">
          <Link href="/shelter/followups">
            {locale === "en"
              ? "Invalid filters. Reset filters"
              : "篩選條件無效，重新篩選"}
          </Link>
        </p>
      )}
      {notice && (
        <p
          className="followup-feedback"
          role={
            result === "reminded" || result === "sent" || result === "reviewed"
              ? "status"
              : "alert"
          }
        >
          {notice}
        </p>
      )}
      {report && <ReportTable report={report} en={locale === "en"} />}
      {!isStaff && reports.length > 0 && (
        <section id="journey-list">
          <h2>{m.journeys}</h2>
          <ul>
            {reports
              .filter((r) => r.sequence === 1)
              .map((r) => (
                <li key={r.id} id={"pet-" + r.petId}>
                  <Link href={"/me/adopted/" + r.petId}>
                    {display(r.petName, locale === "en")} · {m.journey}
                  </Link>
                </li>
              ))}
          </ul>
        </section>
      )}
      {!reports.length && (
        <p className="flow-panel">{isStaff ? m.staffEmpty : m.ownerEmpty}</p>
      )}
      {isStaff && reports.length > 0 && (
        <p>
          {locale === "en"
            ? "All check-in records below are shown regardless of the report filters."
            : "以下為全部回報紀錄，不受上方月報篩選影響。"}
        </p>
      )}
      {groups.map(
        ([heading, items]) =>
          items.length > 0 && (
            <section key={heading} className="followup-group">
              <h2>{heading}</h2>
              {items.map((item) => (
                <Report
                  key={item.id}
                  en={locale === "en"}
                  item={item}
                  mode={mode}
                  m={m}
                  date={date}
                  now={now}
                />
              ))}
            </section>
          ),
      )}
      {isStaff && (
        <>
          <JourneyHelp status={help} />
          <StaffPhotos result={photoReview} />
        </>
      )}
    </div>
  );
}
