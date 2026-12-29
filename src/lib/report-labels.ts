import type { FollowupReport } from "@/server/followup-report";
import { display } from "./display";
export function presentation(r: FollowupReport, en: boolean) {
  const t = (zh: string, english: string) => (en ? english : zh);
  const all = t("全部", "All");
  const status = {
    all,
    pendingReview: t("待追蹤（未檢閱／逾期）", "Action needed (unread / overdue)"),
    submitted: t("已回報", "Submitted"),
    onTime: t("準時", "On time"),
    late: t("補交", "Late"),
    upcoming: t("未到期未回報", "Pending, not due"),
    overdue: t("逾期未回報", "Overdue"),
  };
  const wellbeing = {
    all,
    SETTLING_IN: t("正在適應", "Settling in"),
    DOING_WELL: t("生活穩定", "Doing well"),
    NEEDS_SUPPORT: t("需要協助", "Needs support"),
    missing: t("未填", "Missing"),
  };
  const headers = en
    ? [
        "Pet",
        "Case ID",
        "Check-in",
        "Due",
        "Submitted",
        "Status",
        "Wellbeing",
        "Review",
        "Last reminder",
      ]
    : [
        "毛孩",
        "案件識別碼",
        "期別",
        "到期時間",
        "回報時間",
        "狀態",
        "近況",
        "檢閱",
        "最近提醒",
      ];
  const values = (v: FollowupReport["rows"][number]) => [
    display(v.petName, en),
    v.applicationId,
    v.sequence,
    v.dueAt,
    v.submittedAt,
    status[v.status],
    wellbeing[v.wellbeing],
    v.acknowledgedAt
      ? t("已檢閱", "Reviewed")
      : v.submittedAt
        ? t("未檢閱", "Unread")
        : "—",
    v.remindedAt,
  ];
  const a = r.totals;
  const metrics: [string, number | string][] = [
    [t("應追蹤", "Expected"), a.total],
    [status.submitted, a.submitted],
    [status.upcoming, a.upcoming],
    [status.overdue, a.overdue],
    [wellbeing.NEEDS_SUPPORT, a.support],
  ];
  const rate = t("到期回報率", "Submission rate among due records");
  const empty = t("尚無到期紀錄", "No records due");
  const categories = Object.entries(r.wellbeing).map(
    ([k, n]) => [wellbeing[k as keyof typeof r.wellbeing], n] as const,
  );
  return {
    t,
    status,
    wellbeing,
    headers,
    values,
    metrics,
    rate,
    empty,
    categories,
    detail: t("回報明細", "Follow-up details"),
    month:
      r.filters.month === "all" ? t("全部月份", "All months") : r.filters.month,
  };
}
