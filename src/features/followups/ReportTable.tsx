import { display } from "@/lib/display";
import { presentation } from "@/lib/report-labels";
import {
  currentMonth,
  shiftMonth,
  type ReportFilters,
} from "@/lib/followup-report";
import type { FollowupReport } from "@/server/followup-report";
import { ReminderControl } from "./ReminderControl";
export function ReportTable({
  report: r,
  en,
}: {
  report: FollowupReport;
  en: boolean;
}) {
  const p = presentation(r, en),
    { t } = p,
    f = r.filters,
    a = r.totals;
  const url = (patch: Partial<ReportFilters>) =>
    "?" + new URLSearchParams({ ...f, ...patch });
  const month = f.month === "all" ? currentMonth(r.asOf) : f.month;
  const date = new Intl.DateTimeFormat(en ? "en" : "zh-TW", {
    timeZone: "Asia/Taipei",
    dateStyle: "short",
    timeStyle: "short",
  });
  return (
    <section className="flow-panel monthly">
      <div className="monthly-heading">
        <h2>
          {t("近況月報", "Follow-up report")} · {p.month}
        </h2>
        <a
          className="monthly-export"
          href={"/shelter/followups/export" + url({})}
        >
          {t("下載 Excel", "Download Excel")}
        </a>
      </div>
      <p>
        {display(r.shelter, en)} · {t("台北時間", "Taipei time")}{" "}
        {date.format(r.asOf)}
      </p>
      <nav aria-label={t("月份與快速篩選", "Months and shortcuts")}>
        {month !== "1000-01" && (
          <a href={url({ month: shiftMonth(month, -1) })}>
            {t("上個月", "Previous month")}
          </a>
        )}
        {month !== "9999-12" && (
          <a href={url({ month: shiftMonth(month, 1) })}>
            {t("下個月", "Next month")}
          </a>
        )}
        <a href={url({ month: "all" })}>{t("全部月份", "All months")}</a>
        <a href={url({ status: "overdue", wellbeing: "all" })}>
          {t("只看逾期", "Overdue only")}
        </a>
        <a href={url({ status: "all", wellbeing: "NEEDS_SUPPORT" })}>
          {t("只看需要協助", "Needs support only")}
        </a>
      </nav>
      <form method="get" key={url({})}>
        <label>
          {t("到期年月", "Due month")}
          <input
            type="month"
            min="1000-01"
            max="9999-12"
            name="month"
            defaultValue={f.month === "all" ? "" : month}
          />
        </label>
        {(["status", "wellbeing"] as const).map((key, i) => (
          <label key={key}>
            {p.headers[5 + i]}
            <select name={key} defaultValue={f[key]}>
              {Object.entries(p[key]).map(([v, label]) => (
                <option key={v} value={v}>
                  {label}
                </option>
              ))}
            </select>
          </label>
        ))}
        <button>{t("套用篩選", "Apply filters")}</button>
      </form>
      <h3>{t("符合條件的回報", "Matching check-ins")}</h3>
      <dl>
        {p.metrics.map(([k, v]) => (
          <div key={k}>
            <dt>{k}</dt>
            <dd>{v}</dd>
          </div>
        ))}
      </dl>
      <p>
        {p.rate}　{a.rate === null ? p.empty : (a.rate * 100).toFixed(1) + "%"}{" "}
        · {t("到期且已交／全部已到期", "Due and submitted / all due")}{" "}
        {a.received}/{a.due}
      </p>
      <h3>{t("領養人自述近況", "Self-reported wellbeing")}</h3>
      <dl className="wellbeing-totals">
        {p.categories.map(([k, v]) => (
          <div key={k}>
            <dt>{k}</dt>
            <dd>{v}</dd>
          </div>
        ))}
      </dl>

      <p>
        {t(
          "提醒會送到站內通知，電子郵件為模擬寄送。服務休眠時，自動提醒會延後至恢復後補查。",
          "Reminders arrive in the app. Email is simulated. Scheduled checks resume after the service wakes.",
        )}
      </p>
      {!r.rows.length ? (
        <p>{t("沒有符合條件的回報", "No matching check-ins")}</p>
      ) : (
        <div
          className="monthly-scroll"
          role="region"
          aria-label={p.detail}
          tabIndex={0}
        >
          <p className="scroll-hint">
            {t(
              "向右捲動查看完整欄位及提醒操作。",
              "Scroll right for more columns and reminder actions.",
            )}
          </p>
          <table>
            <caption>{p.detail}</caption>
            <thead>
              <tr>
                {[...p.headers, t("操作", "Actions")].map((k) => (
                  <th scope="col" key={k}>
                    {k}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {r.rows.map((row) => (
                <tr key={row.id}>
                  {p.values(row).map((v, i) => (
                    <td key={p.headers[i]}>
                      {v instanceof Date ? date.format(v) : (v ?? "—")}
                    </td>
                  ))}
                  <td>
                    <a href={"#report-" + row.id}>
                      {t("查看回報", "View check-in")}
                    </a>
                    <ReminderControl
                      row={row}
                      filters={f}
                      now={r.asOf}
                      en={en}
                    />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}
