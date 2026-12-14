import { matchText } from "../../src/lib/matching/copy";
import {
  checkinPath,
  noticeBody,
  noticeTitle,
} from "../../src/lib/notice-display";
import { describe, it, expect } from "vitest";
import { display, ageLabel } from "../../src/lib/display";
describe("localized animal records", () => {
  it("keeps source text and unknown submissions intact", () => {
    expect(display("臺北市", true)).toBe("Taipei City");
    expect(display("黃金獵犬", true)).toBe("Golden Retriever");
    expect(display("黃金獵犬", false)).toBe("黃金獵犬");
    expect(display("自訂介紹", true)).toBe("自訂介紹");
    expect(
      display("小栗丸喜歡在安靜的角落陪伴你，熟悉後會主動靠近打招呼。", true),
    ).toContain("quiet");
  });
  it("formats age without zero units or incorrect plurals", () => {
    expect(ageLabel(113, true)).toBe("9 years, 5 months");
    expect(ageLabel(12, true)).toBe("1 year");
    expect(ageLabel(1, true)).toBe("1 month");
    expect(ageLabel(0, false)).toBe("0 個月");
    expect(ageLabel(11, false)).toBe("11 個月");
    expect(ageLabel(12, false)).toBe("1 歲");
    expect(ageLabel(102, false)).toBe("8 歲 6 個月");
  });
});

it("renders stored notices in the selected language", () => {
  expect(noticeTitle("領養申請 · Adoption application", true)).toBe(
    "Adoption application",
  );
  expect(noticeTitle("領養申請 · Adoption application", false)).toBe(
    "領養申請",
  );
  expect(noticeBody("斑斑 · SUBMITTED", true)).toContain("Submitted");
  expect(
    noticeBody("請查看。 Your scheduled adoption check-in is ready.", true),
  ).toContain("/me/followups");
});
it("switches stored match explanations in both directions without changing custom text", () => {
  expect(matchText("活動量相近", true)).toBe("Activity levels align");
  expect(matchText("Activity levels align", false)).toBe("活動量相近");
  expect(matchText("Custom explanation", false)).toBe("Custom explanation");
});
it("keeps the original name searchable and translates donation purposes", () => {
  expect(display("小栗丸", true)).toBe("Xiao Li Wan (小栗丸)");
  expect(display("醫療", true)).toBe("Veterinary care");
  expect(display("醫療", false)).toBe("醫療");
});
it("recognizes hyphenated notification titles", () => {
  expect(noticeTitle("毛孩近況回報提醒 / Adoption check-in", true)).toBe(
    "Adoption check-in",
  );
});

it("links only local check-in anchors and keeps both translations", () => {
  const path = "/me/followups#report-check_1";
  const body = "請回報。 Share an update.";
  expect(checkinPath(body + " " + path)).toBe(path);
  expect(noticeBody(body, true)).toBe("Share an update.");
  expect(noticeBody(body, false)).toBe("請回報。");
  for (const value of [
    "https://example.test" + path,
    "/" + path,
    path + "?redirect=outside",
    path + "/other",
  ])
    expect(checkinPath(value)).toBeUndefined();
});
