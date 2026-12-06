import { it, expect } from "vitest";
import ExcelJS from "exceljs";
import { buildWorkbook } from "@/server/followup-workbook";
import { parseFilters } from "@/lib/followup-report";
it.each(["en", "zh-TW"] as const)(
  "round trips typed dates, rates and literal text in %s",
  async (locale) => {
    const asOf = new Date("2026-12-31T16:00Z");
    for (const size of [0, 125]) {
      const bytes = await buildWorkbook(
        {
          asOf,
          shelter: "home",
          filters: parseFilters({}, asOf),
          totals: {
            total: size,
            due: size,
            received: size,
            rate: size ? 1 : null,
            submitted: size,
            upcoming: 0,
            overdue: 0,
            support: 0,
          },
          wellbeing: {
            missing: size,
            NEEDS_SUPPORT: 0,
            DOING_WELL: 0,
            SETTLING_IN: 0,
          },
          rows: Array.from({ length: size }, (_, i) => ({
            id: String(i),
            applicationId: "case",
            petName: "=+-@"[i % 4] + "1",
            hasOwner: true,
            sequence: 1,
            dueAt: asOf,
            submittedAt: asOf,
            acknowledgedAt: null,
            remindedAt: null,
            reminders: [],
            status: "onTime" as const,
            wellbeing: "missing" as const,
          })),
        },
        locale,
      );
      const book = new ExcelJS.Workbook();
      await book.xlsx.load(bytes);
      expect(book.worksheets).toHaveLength(2);
      const [summary, detail] = book.worksheets;
      expect(detail.name).toBe(
        locale === "en" ? "Follow-up details" : "回報明細",
      );
      expect(detail.rowCount).toBe(size + 1);
      if (size) {
        for (let i = 0; i < 4; i++)
          expect(detail.getCell("A" + (i + 2)).value).toBe("=+-@"[i] + "1");
        expect(detail.getCell("D2").value).toEqual(
          new Date("2027-01-01T00:00Z"),
        );
        expect(summary.getColumn(2).values).toContain(1);
      }
    }
  },
);
