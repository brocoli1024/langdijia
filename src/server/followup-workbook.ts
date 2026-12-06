import { display } from "@/lib/display";
import ExcelJS from "exceljs";
import type { FollowupReport } from "./followup-report";
import { presentation } from "@/lib/report-labels";
import { taipeiDate } from "@/lib/followup-report";
export async function buildWorkbook(r: FollowupReport, locale: string) {
  const p = presentation(r, locale === "en"),
    { t } = p;
  const book = new ExcelJS.Workbook();
  const s = book.addWorksheet(t("統計摘要", "Summary")),
    d = book.addWorksheet(p.detail);
  s.addRows([
    [t("項目", "Metric"), t("數值", "Value")],
    [t("機構", "Shelter"), display(r.shelter, locale === "en")],
    [t("到期月份", "Due month"), p.month],
    [p.headers[5], p.status[r.filters.status]],
    [p.headers[6], p.wellbeing[r.filters.wellbeing]],
    [
      t("產製時間（台北）", "Generated (Taipei time for all dates)"),
      taipeiDate(r.asOf),
    ],
    ...p.metrics,
    [t("已到期", "Due"), r.totals.due],
    [t("到期且已交", "Due and submitted"), r.totals.received],
  ]);
  s.addRow([p.rate, r.totals.rate ?? p.empty]).getCell(2).numFmt = "0.0%";
  s.addRows([
    [t("領養人自述近況", "Self-reported wellbeing"), t("筆數", "Count")],
    ...p.categories,
  ]);
  d.addRow(p.headers);
  for (const row of r.rows)
    d.addRow(p.values(row).map((v) => (v instanceof Date ? taipeiDate(v) : v)));
  for (const sheet of [s, d]) {
    sheet.views = [{ state: "frozen", ySplit: 1 }];
    sheet.autoFilter = {
      from: "A1",
      to: { row: sheet.rowCount, column: sheet.columnCount },
    };
    sheet.columns.forEach((c, i) => {
      c.width = sheet === s || i === 1 ? 38 : 23;
    });
    sheet.eachRow((row) =>
      row.eachCell((cell) => {
        cell.alignment = { wrapText: true, vertical: "middle" };
        if (cell.value instanceof Date) cell.numFmt = "yyyy-mm-dd hh:mm";
      }),
    );
    sheet.getRow(1).font = { bold: true, color: { argb: "FFFFFFFF" } };
    sheet.getRow(1).fill = {
      type: "pattern",
      pattern: "solid",
      fgColor: { argb: "FF21584E" },
    };
  }
  return book.xlsx.writeBuffer();
}
