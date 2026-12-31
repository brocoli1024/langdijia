import { afterEach, describe, expect, it, vi } from "vitest";
import { createHmac } from "node:crypto";
import {
  APPLICATION_EMAIL_STATUSES,
  getApplicationEmailPriority,
  isApplicationEmailStatus,
  isUrgentApplicationEmailStatus,
  isValidApplicationStatusContext,
  readApplicationEmailFormat,
  renderApplicationStatusEmail,
  sanitizeRecipientGreetingName,
  sendApplicationStatusEmail,
  type ApplicationEmailStatus,
} from "../../src/server/adoption/application-email";
import {
  createFollowupEmailLimiter,
  type GasEmailWarning,
} from "../../src/server/adoption/followup-email";

const FAKE_GAS_URL =
  "https://script.google.com/macros/s/AKfycb_appEmailTest_046/exec";
const FAKE_SECRET =
  "fedcba9876543210fedcba9876543210fedcba9876543210fedcba9876543210";
const GOOGLE_ECHO_URL =
  "https://script.googleusercontent.com/macros/echo?user_content_key=app-token&lib=app-lib";
const SITE_URL = "https://adopt-shelter.tw";
const RECIPIENT = "applicant@care-home.tw";
const FIXED_NOW = 1_772_400_000_000;

const readyConfig = {
  status: "ready" as const,
  webAppUrl: FAKE_GAS_URL,
  sharedSecret: FAKE_SECRET,
  siteOrigin: SITE_URL,
};

const baseUser = {
  email: RECIPIENT,
  locale: "zh-TW",
  name: "王小明",
  nickname: "小明",
  isDemo: false,
  suspendedAt: null,
};

function decodeHtmlEntities(value: string): string {
  return value
    .replaceAll("&lt;", "<")
    .replaceAll("&gt;", ">")
    .replaceAll("&quot;", '"')
    .replaceAll("&#39;", "'")
    .replaceAll("&amp;", "&");
}

function extractHtmlParagraphs(html: string): string[] {
  const matches = Array.from(html.matchAll(/<p>([\s\S]*?)<\/p>/g));
  return matches.map((m) => decodeHtmlEntities(m[1] ?? ""));
}

function redirectResponse(location = GOOGLE_ECHO_URL, status = 302) {
  return new Response(null, { status, headers: { Location: location } });
}

function okJsonResponse(id = "n-ok") {
  return new Response(JSON.stringify({ ok: true, id }), {
    status: 200,
    headers: { "Content-Type": "application/json" },
  });
}

afterEach(() => {
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
});

describe("application status email validation, priority, and format", () => {
  it("accepts only the five review statuses and classifies urgent vs normal priority", () => {
    expect(APPLICATION_EMAIL_STATUSES).toEqual([
      "IN_REVIEW",
      "NEED_INFO",
      "HOME_VISIT",
      "APPROVED",
      "REJECTED",
    ]);
    for (const s of APPLICATION_EMAIL_STATUSES) {
      expect(isApplicationEmailStatus(s)).toBe(true);
      expect(
        isValidApplicationStatusContext({
          kind: "application_status",
          status: s,
          petName: "橘子",
        }),
      ).toBe(true);
    }
    expect(isUrgentApplicationEmailStatus("NEED_INFO")).toBe(true);
    expect(isUrgentApplicationEmailStatus("APPROVED")).toBe(true);
    expect(isUrgentApplicationEmailStatus("REJECTED")).toBe(true);
    expect(isUrgentApplicationEmailStatus("IN_REVIEW")).toBe(false);
    expect(isUrgentApplicationEmailStatus("HOME_VISIT")).toBe(false);
    expect(getApplicationEmailPriority("APPROVED")).toBe(1);
    expect(getApplicationEmailPriority("IN_REVIEW")).toBe(0);

    expect(isApplicationEmailStatus("SUBMITTED")).toBe(false);
    expect(isApplicationEmailStatus("WITHDRAWN")).toBe(false);
    expect(isApplicationEmailStatus("DRAFT")).toBe(false);
    expect(
      isValidApplicationStatusContext({
        kind: "application_status",
        status: "SUBMITTED" as ApplicationEmailStatus,
        petName: "橘子",
      }),
    ).toBe(false);
  });

  it("defaults APPLICATION_EMAIL_FORMAT to text and switches to multipart explicitly", () => {
    expect(readApplicationEmailFormat({})).toBe("text");
    expect(readApplicationEmailFormat({ APPLICATION_EMAIL_FORMAT: "" })).toBe("text");
    expect(readApplicationEmailFormat({ APPLICATION_EMAIL_FORMAT: "text" })).toBe("text");
    expect(readApplicationEmailFormat({ APPLICATION_EMAIL_FORMAT: "html" })).toBe("text");
    expect(readApplicationEmailFormat({ APPLICATION_EMAIL_FORMAT: "multipart" })).toBe(
      "multipart",
    );
    expect(readApplicationEmailFormat({ APPLICATION_EMAIL_FORMAT: " MULTIPART " })).toBe(
      "multipart",
    );
  });
});

describe("application status email AC2 copy & AC3 plain-text rendering", () => {
  it("renders all five statuses with natural differentiated zh-TW/en copy, safe greeting, actual submittedAt Taipei date, and neutral fallback", () => {
    const zhSubjects = new Set<string>();
    const enSubjects = new Set<string>();
    const zhBodies = new Set<string>();
    const enBodies = new Set<string>();
    const submittedUtc = new Date("2026-03-01T17:30:00Z"); // 2026-03-02 in Asia/Taipei

    for (const status of APPLICATION_EMAIL_STATUSES) {
      const zhDefault = renderApplicationStatusEmail({
        locale: "zh-TW",
        context: {
          kind: "application_status",
          status,
          petName: "Mochi & Boba",
          submittedAt: submittedUtc,
        },
        recipientNickname: "阿明",
        recipientName: "王大明",
      });
      const zhFallback = renderApplicationStatusEmail({
        locale: "zh-TW",
        context: {
          kind: "application_status",
          status,
          petName: "橘子",
          submittedAt: null,
        },
      });
      const zhMultipart = renderApplicationStatusEmail({
        locale: "zh-TW",
        format: "multipart",
        context: {
          kind: "application_status",
          status,
          petName: "Mochi & Boba",
          submittedAt: submittedUtc,
        },
        recipientNickname: "阿明",
        recipientName: "王大明",
      });
      const enDefault = renderApplicationStatusEmail({
        locale: "en",
        context: {
          kind: "application_status",
          status,
          petName: "Mochi & Boba",
          submittedAt: submittedUtc,
        },
        recipientNickname: "Alex",
      });
      const enMultipart = renderApplicationStatusEmail({
        locale: "en",
        format: "multipart",
        context: {
          kind: "application_status",
          status,
          petName: "Mochi & Boba",
          submittedAt: submittedUtc,
        },
        recipientNickname: "Alex",
      });

      // Default is true plain-text without html
      expect(zhDefault.html).toBeUndefined();
      expect(enDefault.html).toBeUndefined();

      // Subjects include sanitized pet name, stay distinct, and have no colons/semicolons
      expect(zhDefault.subject).toContain("Mochi & Boba");
      expect(enDefault.subject).toContain("Mochi & Boba");
      expect(zhFallback.subject).toContain("橘子");
      expect(zhDefault.subject.startsWith("浪抵家｜")).toBe(true);
      expect(enDefault.subject.startsWith("LangDiJia | ")).toBe(true);
      zhSubjects.add(zhDefault.subject);
      enSubjects.add(enDefault.subject);

      // Safe nickname preferred over name; neutral fallback when missing
      expect(zhDefault.text.startsWith("阿明 您好，")).toBe(true);
      expect(zhDefault.text).not.toContain("王大明");
      expect(zhFallback.text.startsWith("您好，")).toBe(true);
      expect(enDefault.text.startsWith("Hello Alex,")).toBe(true);

      // Actual Taipei date when submittedAt exists; neutral degradation when missing
      expect(zhDefault.text).toContain("2026-03-02");
      expect(enDefault.text).toContain("2026-03-02");
      expect(zhFallback.text).not.toMatch(/\d{4}-\d{2}-\d{2}/);
      expect(zhFallback.text).not.toContain("null");
      expect(zhFallback.text).not.toContain("undefined");

      // Accurate manual path, consistent 5 short paragraphs separated by blank lines, no links/URLs/colons/semicolons
      expect(zhDefault.text).toContain("「我的帳戶」→「領養進度」");
      expect(enDefault.text).toContain("My account → Applications");
      expect(zhDefault.text.split("\n\n")).toHaveLength(5);
      expect(enDefault.text.split("\n\n")).toHaveLength(5);
      expect(zhDefault.text).not.toMatch(/\n{3,}|\r/);
      expect(enDefault.text).not.toMatch(/\n{3,}|\r/);
      for (const piece of [
        zhDefault.subject,
        enDefault.subject,
        zhDefault.text,
        enDefault.text,
        zhMultipart.html!,
      ]) {
        expect(piece).not.toMatch(/https?:\/\//i);
        expect(piece).not.toMatch(/www\./i);
        expect(piece).not.toMatch(/mailto:|tel:/i);
        expect(piece).not.toContain("/me/applications");
        expect(piece).not.toContain(SITE_URL);
      }
      for (const piece of [
        zhDefault.subject,
        enDefault.subject,
        zhDefault.text,
        enDefault.text,
      ]) {
        expect(piece).not.toMatch(/[:：;；]/);
      }

      // Multipart toggle preserves exact-parity minimal HTML with escaping and zero links/tags
      expect(zhMultipart.html).toContain('<!doctype html><html lang="zh-Hant">');
      expect(zhMultipart.html).toContain("Mochi &amp; Boba");
      expect(zhMultipart.html).not.toMatch(
        /<(?:a|button|img|style|script|link|svg|iframe|div|hr|h1)\b/i,
      );
      expect(zhMultipart.html).not.toContain("href=");
      expect(extractHtmlParagraphs(zhMultipart.html!)).toEqual(
        zhMultipart.text.split("\n\n"),
      );
      expect(enMultipart.html).toContain('<!doctype html><html lang="en">');
      expect(enMultipart.html).toContain("Mochi &amp; Boba");
      expect(enMultipart.html).not.toMatch(
        /<(?:a|button|img|style|script|link|svg|iframe|div|hr|h1)\b/i,
      );
      expect(enMultipart.html).not.toContain("href=");
      expect(extractHtmlParagraphs(enMultipart.html!)).toEqual(
        enMultipart.text.split("\n\n"),
      );

      zhBodies.add(zhDefault.text);
      enBodies.add(enDefault.text);
    }

    expect(zhSubjects.size).toBe(5);
    expect(enSubjects.size).toBe(5);
    expect(zhBodies.size).toBe(5);
    expect(enBodies.size).toBe(5);

    // Verify explicit status, next step, and non-completion clarity for every status
    const expectedStatusCopy: Readonly<
      Record<
        ApplicationEmailStatus,
        { zh: readonly string[]; en: readonly string[] }
      >
    > = {
      IN_REVIEW: {
        zh: ["「審核中」", "目前無須補充其他資料"],
        en: ["in review", "Nothing else is needed from you right now"],
      },
      NEED_INFO: {
        zh: ["「請補件」", "「補充資料」", "「送出補件」", "請勿直接回信提供個人資料"],
        en: [
          "Information requested",
          "Additional information",
          "Send information",
          "do not reply to this email with personal information",
        ],
      },
      HOME_VISIT: {
        zh: ["「家訪」", "家訪時間與方式仍待雙方協調"],
        en: ["home visit", "still to be coordinated"],
      },
      APPROVED: {
        zh: ["「已核准」", "核准尚未代表領養流程完成", "交接時間與方式仍需與送養方共同安排"],
        en: [
          "has been approved",
          "Approval does not mean the adoption is complete yet",
          "Handoff timing and details still need to be arranged",
        ],
      },
      REJECTED: {
        zh: ["「未通過」", "衷心感謝您的愛心"],
        en: ["not approved", "Thank you for your kindness"],
      },
    };
    for (const status of APPLICATION_EMAIL_STATUSES) {
      const zh = renderApplicationStatusEmail({
        locale: "zh-TW",
        context: { kind: "application_status", status, petName: "橘子" },
      });
      const en = renderApplicationStatusEmail({
        locale: "en",
        context: { kind: "application_status", status, petName: "Mochi" },
      });
      for (const token of expectedStatusCopy[status].zh) {
        expect(zh.text, `${status} zh missing ${token}`).toContain(token);
      }
      for (const token of expectedStatusCopy[status].en) {
        expect(en.text, `${status} en missing ${token}`).toContain(token);
      }
    }
  });

  it("renders NEED_INFO with exact bilingual subject, safe supplement path, optional Taipei date degradation, and strict safety checks", () => {
    const submittedUtc = new Date("2026-03-01T17:30:00Z"); // 2026-03-02 in Asia/Taipei
    const secretNote = "私密住家照片與薪資證明";
    const contextWithExtra = {
      kind: "application_status" as const,
      status: "NEED_INFO" as const,
      petName: "橘子",
      submittedAt: submittedUtc,
      note: secretNote,
      reviewerNote: secretNote,
    };

    const zhWithDate = renderApplicationStatusEmail({
      locale: "zh-TW",
      context: contextWithExtra,
      recipientNickname: "阿明",
      recipientName: "王大明",
    });
    const zhWithoutDate = renderApplicationStatusEmail({
      locale: "zh-TW",
      context: {
        kind: "application_status",
        status: "NEED_INFO",
        petName: "橘子",
        submittedAt: null,
      },
    });
    const zhInvalidDate = renderApplicationStatusEmail({
      locale: "zh-TW",
      context: {
        kind: "application_status",
        status: "NEED_INFO",
        petName: "橘子",
        submittedAt: new Date("invalid"),
      },
    });
    const enWithDate = renderApplicationStatusEmail({
      locale: "en",
      context: {
        kind: "application_status",
        status: "NEED_INFO",
        petName: "Mochi & Boba",
        submittedAt: submittedUtc,
      },
      recipientNickname: "Alex",
    });
    const enWithoutDate = renderApplicationStatusEmail({
      locale: "en",
      context: {
        kind: "application_status",
        status: "NEED_INFO",
        petName: "Mochi & Boba",
      },
    });
    const enMultipartUnsafe = renderApplicationStatusEmail({
      locale: "en",
      format: "multipart",
      context: {
        kind: "application_status",
        status: "NEED_INFO",
        petName: "evil.example\r\nBcc: attacker@evil.test",
        submittedAt: submittedUtc,
      },
      recipientNickname: "0912345678",
    });

    // Priority stays urgent and default format stays pure plain text
    expect(isUrgentApplicationEmailStatus("NEED_INFO")).toBe(true);
    expect(getApplicationEmailPriority("NEED_INFO")).toBe(1);
    expect(zhWithDate.html).toBeUndefined();
    expect(enWithDate.html).toBeUndefined();

    // Subjects include sanitized pet name without colon/semicolon, or fall back generically when unsafe
    expect(zhWithDate.subject).toBe("浪抵家｜橘子 領養申請待補件");
    expect(zhWithoutDate.subject).toBe("浪抵家｜橘子 領養申請待補件");
    expect(enWithDate.subject).toBe(
      "LangDiJia | Mochi & Boba adoption application information requested",
    );
    expect(enWithoutDate.subject).toBe(
      "LangDiJia | Mochi & Boba adoption application information requested",
    );
    expect(enMultipartUnsafe.subject).toBe(
      "LangDiJia | Adoption application information requested",
    );
    expect(zhWithDate.subject).not.toContain(secretNote);
    expect(enMultipartUnsafe.subject).not.toMatch(/[\r\n]/);

    // Exact Traditional Chinese wording with date and natural degradation without date
    expect(zhWithDate.text.split("\n\n")).toEqual([
      "阿明 您好，",
      "您於 2026-03-02 送出的 橘子 領養申請目前為「請補件」。",
      "請到浪抵家的「我的帳戶」→「領養進度」查看送養方的說明。在「補充資料」欄填寫回覆後，按「送出補件」。",
      "為保護您的隱私，請勿直接回信提供個人資料。",
      "浪抵家 領養關懷中心",
    ]);
    expect(zhWithoutDate.text.split("\n\n")).toEqual([
      "您好，",
      "您送出的 橘子 領養申請目前為「請補件」。",
      "請到浪抵家的「我的帳戶」→「領養進度」查看送養方的說明。在「補充資料」欄填寫回覆後，按「送出補件」。",
      "為保護您的隱私，請勿直接回信提供個人資料。",
      "浪抵家 領養關懷中心",
    ]);
    expect(zhInvalidDate.text).toBe(zhWithoutDate.text);
    expect(zhWithDate.text).not.toContain("王大明");
    expect(zhWithDate.text.match(/請補件/g)).toHaveLength(1);
    expect(zhWithDate.text.match(/「我的帳戶」→「領養進度」/g)).toHaveLength(1);
    expect(zhWithDate.text.match(/送出補件/g)).toHaveLength(1);

    // English wording aligned with in-app labels and safe reply guidance
    expect(enWithDate.text.split("\n\n")).toEqual([
      "Hello Alex,",
      "Your adoption application for Mochi & Boba, submitted on 2026-03-02, is now marked as Information requested.",
      "Open My account → Applications in LangDiJia to view the rehoming party's note. Enter your reply in the Additional information field, then select Send information.",
      "For your privacy, please do not reply to this email with personal information.",
      "LangDiJia Adoption Care",
    ]);
    expect(enWithoutDate.text.split("\n\n")).toEqual([
      "Hello,",
      "Your adoption application for Mochi & Boba is now marked as Information requested.",
      "Open My account → Applications in LangDiJia to view the rehoming party's note. Enter your reply in the Additional information field, then select Send information.",
      "For your privacy, please do not reply to this email with personal information.",
      "LangDiJia Adoption Care",
    ]);
    expect(enWithDate.text.match(/Information requested/g)).toHaveLength(1);
    expect(enWithDate.text.match(/My account → Applications/g)).toHaveLength(1);
    expect(enWithDate.text.match(/Additional information/g)).toHaveLength(1);
    expect(enWithDate.text.match(/Send information/g)).toHaveLength(1);

    // Unsafe pet name and recipient degrade naturally; multipart HTML mirrors plain text without links
    expect(enMultipartUnsafe.text.startsWith("Hello,")).toBe(true);
    expect(enMultipartUnsafe.text).toContain(
      "Your adoption application for the pet, submitted on 2026-03-02, is now marked as Information requested.",
    );
    expect(enMultipartUnsafe.html).toContain('<!doctype html><html lang="en">');
    expect(enMultipartUnsafe.html).not.toMatch(
      /<(?:a|button|img|style|script|link|svg|iframe|div|hr|h1)\b/i,
    );
    expect(extractHtmlParagraphs(enMultipartUnsafe.html!)).toEqual(
      enMultipartUnsafe.text.split("\n\n"),
    );

    // Strict safety invariants across all outputs
    for (const rendered of [
      zhWithDate,
      zhWithoutDate,
      zhInvalidDate,
      enWithDate,
      enWithoutDate,
      enMultipartUnsafe,
    ]) {
      for (const piece of [rendered.subject, rendered.text]) {
        expect(piece).not.toMatch(/[:：;；]/);
        expect(piece).not.toMatch(/https?:\/\//i);
        expect(piece).not.toMatch(/www\./i);
        expect(piece).not.toContain("/me/applications");
        expect(piece).not.toContain(SITE_URL);
        expect(piece).not.toContain(secretNote);
        expect(piece).not.toContain("evil.example");
        expect(piece).not.toContain("attacker@evil.test");
        expect(piece).not.toContain("0912345678");
        expect(piece).not.toContain("null");
        expect(piece).not.toContain("undefined");
      }
    }
  });

  it("sanitizes unsafe pet names and recipient nicknames/names", () => {
    const unsafeValues = [
      "",
      "Mimi\r\nBcc: evil@attacker.test",
      "<script>alert(1)</script>",
      "Visit https://evil.test/login",
      "owner@evil.test",
      "Cat\u202Eevil",
      "小花\u00AD測試",
      "貓咪.台灣",
      "測試。com",
      "貓咪｡tw",
      "xn--bcher-kva.example",
      "0912345678",
      "+886 912 345 678",
      "(02) 2345-6789",
      "tel:0912345678",
      "line:myid",
    ];
    for (const bad of unsafeValues) {
      expect(sanitizeRecipientGreetingName(bad, bad)).toBeNull();
      const zh = renderApplicationStatusEmail({
        locale: "zh-TW",
        format: "multipart",
        context: {
          kind: "application_status",
          status: "HOME_VISIT",
          petName: bad,
        },
        recipientNickname: bad,
        recipientName: bad,
      });
      const en = renderApplicationStatusEmail({
        locale: "en",
        format: "multipart",
        context: {
          kind: "application_status",
          status: "REJECTED",
          petName: bad,
        },
        recipientNickname: bad,
        recipientName: bad,
      });
      expect(zh.text.startsWith("您好，")).toBe(true);
      expect(en.text.startsWith("Hello,")).toBe(true);
      expect(zh.subject).toBe("浪抵家｜領養申請進入家訪階段");
      expect(en.subject).toBe(
        "LangDiJia | Adoption application not approved",
      );
      expect(zh.subject).not.toMatch(/[\r\n:：;；]/);
      expect(en.subject).not.toMatch(/[\r\n:：;；]/);
      expect(zh.subject).not.toContain("evil");
      expect(en.subject).not.toContain("evil");
      expect(zh.text).toContain("毛孩");
      expect(en.text).toContain("the pet");
      expect(zh.html).not.toContain("<script>");
      expect(en.html).not.toContain("<script>");
      expect(zh.text).not.toContain("evil@attacker.test");
      expect(zh.text).not.toContain("0912");
      expect(en.text).not.toContain("evil.test");
      expect(extractHtmlParagraphs(zh.html!)).toEqual(zh.text.split("\n\n"));
      expect(extractHtmlParagraphs(en.html!)).toEqual(en.text.split("\n\n"));
    }
    expect(sanitizeRecipientGreetingName("不安全.com", "安全暱稱")).toBe(
      "安全暱稱",
    );

    // Special HTML characters allowed in names/pet names are escaped and match decoded plain text
    const specialRendered = renderApplicationStatusEmail({
      locale: "en",
      format: "multipart",
      context: {
        kind: "application_status",
        status: "HOME_VISIT",
        petName: 'Ben & Jerry\'s "Cat"',
      },
      recipientNickname: "Sam & Jo",
    });
    expect(specialRendered.html).toContain("Sam &amp; Jo");
    expect(specialRendered.html).toContain(
      "Ben &amp; Jerry&#39;s &quot;Cat&quot;",
    );
    expect(extractHtmlParagraphs(specialRendered.html!)).toEqual(
      specialRendered.text.split("\n\n"),
    );
  });
});

describe("sendApplicationStatusEmail transport", () => {
  it("sends true plain-text payload without html by default and supports multipart override", async () => {
    const warnings: GasEmailWarning[] = [];
    const fetchMock = vi
      .fn<typeof fetch>()
      .mockResolvedValueOnce(redirectResponse())
      .mockResolvedValueOnce(okJsonResponse("n-app-text"))
      .mockResolvedValueOnce(redirectResponse())
      .mockResolvedValueOnce(okJsonResponse("n-app-multi"));

    const limiter = createFollowupEmailLimiter({ minIntervalMs: 0 });
    const textResult = await sendApplicationStatusEmail({
      config: readyConfig,
      notificationId: "n-app-text",
      user: baseUser,
      context: {
        kind: "application_status",
        status: "HOME_VISIT",
        petName: "豆花",
        submittedAt: new Date("2026-03-01T16:30:00Z"),
      },
      fetchImpl: fetchMock,
      now: () => FIXED_NOW,
      limiter,
      onWarn: (w) => warnings.push(w),
    });
    expect(textResult).toEqual({ ok: true, id: "n-app-text", attempts: 1 });
    const firstBody = JSON.parse(String(fetchMock.mock.calls[0]?.[1]?.body)) as {
      payload: string;
      signature: string;
    };
    const expectedSig = createHmac("sha256", FAKE_SECRET)
      .update(firstBody.payload, "utf8")
      .digest("hex");
    expect(firstBody.signature).toBe(expectedSig);
    const firstPayload = JSON.parse(firstBody.payload) as Record<string, unknown>;
    expect(firstPayload.html).toBeUndefined();
    expect("html" in firstPayload).toBe(false);
    expect(String(firstPayload.text)).toContain("小明 您好，");
    expect(String(firstPayload.text)).toContain("豆花");
    expect(String(firstPayload.text)).toContain("2026-03-02");

    const multiResult = await sendApplicationStatusEmail({
      config: readyConfig,
      notificationId: "n-app-multi",
      user: baseUser,
      context: {
        kind: "application_status",
        status: "HOME_VISIT",
        petName: "豆花",
      },
      format: "multipart",
      fetchImpl: fetchMock,
      now: () => FIXED_NOW,
      limiter,
      onWarn: (w) => warnings.push(w),
    });
    expect(multiResult).toEqual({ ok: true, id: "n-app-multi", attempts: 1 });
    const secondBody = JSON.parse(String(fetchMock.mock.calls[2]?.[1]?.body)) as {
      payload: string;
    };
    const secondPayload = JSON.parse(secondBody.payload) as Record<string, unknown>;
    expect(typeof secondPayload.html).toBe("string");
    expect(String(secondPayload.html)).toContain('lang="zh-Hant"');
    expect(warnings).toEqual([]);
  });

  it("skips demo, suspended, invalid, and example domains without calling fetch", async () => {
    const fetchMock = vi.fn<typeof fetch>();
    const limiter = createFollowupEmailLimiter({ minIntervalMs: 0 });
    const users = [
      { user: { ...baseUser, isDemo: true }, reason: "demo_user" },
      {
        user: { ...baseUser, suspendedAt: new Date("2026-01-01T00:00:00Z") },
        reason: "suspended_user",
      },
      { user: { ...baseUser, email: "bad-email" }, reason: "invalid_recipient" },
      { user: { ...baseUser, email: "a@example.com" }, reason: "excluded_domain" },
    ] as const;

    for (const item of users) {
      const warnings: GasEmailWarning[] = [];
      const result = await sendApplicationStatusEmail({
        config: readyConfig,
        notificationId: "n-skip",
        user: item.user,
        context: {
          kind: "application_status",
          status: "IN_REVIEW",
          petName: "球球",
        },
        fetchImpl: fetchMock,
        limiter,
        onWarn: (w) => warnings.push(w),
      });
      expect(result).toEqual({ ok: false, skipped: true, reason: item.reason });
      expect(warnings).toEqual([
        { event: "application_email_skipped", reason: item.reason },
      ]);
    }
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("emits redacted warning on bridge failure without leaking secret, email, or pet name", async () => {
    const warnings: GasEmailWarning[] = [];
    const fetchMock = vi
      .fn<typeof fetch>()
      .mockResolvedValueOnce(redirectResponse())
      .mockResolvedValueOnce(
        new Response(JSON.stringify({ ok: false, error: "quota" }), {
          status: 200,
          headers: { "Content-Type": "application/json" },
        }),
      );
    const result = await sendApplicationStatusEmail({
      config: readyConfig,
      notificationId: "n-fail-1",
      user: baseUser,
      context: {
        kind: "application_status",
        status: "APPROVED",
        petName: "秘密毛孩名",
      },
      fetchImpl: fetchMock,
      limiter: createFollowupEmailLimiter({ minIntervalMs: 0 }),
      onWarn: (w) => warnings.push(w),
    });
    expect(result).toEqual({
      ok: false,
      skipped: false,
      reason: "bridge_rejected",
      status: 200,
      attempts: 1,
    });
    const serialized = JSON.stringify(warnings);
    expect(serialized).not.toContain(FAKE_SECRET);
    expect(serialized).not.toContain(RECIPIENT);
    expect(serialized).not.toContain("秘密毛孩名");
    expect(serialized).not.toContain(FAKE_GAS_URL);
  });
});
