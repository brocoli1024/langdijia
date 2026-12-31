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

      // Subjects fixed, distinct, no pet name, no colons/semicolons
      expect(zhDefault.subject).toBe(zhFallback.subject);
      expect(zhDefault.subject.startsWith("浪抵家｜")).toBe(true);
      expect(enDefault.subject.startsWith("LangDiJia | ")).toBe(true);
      expect(zhDefault.subject).not.toContain("Mochi");
      expect(enDefault.subject).not.toContain("Mochi");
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

      // Accurate manual path, no links/URLs/colons/semicolons
      expect(zhDefault.text).toContain("「我的帳戶」→「領養進度」");
      expect(enDefault.text).toContain("My account → Applications");
      expect(zhDefault.text.split("\n\n")).toHaveLength(4);
      expect(enDefault.text.split("\n\n")).toHaveLength(4);
      for (const piece of [
        zhDefault.subject,
        enDefault.subject,
        zhDefault.text,
        enDefault.text,
      ]) {
        expect(piece).not.toMatch(/[:：;；]/);
        expect(piece).not.toMatch(/https?:\/\//i);
        expect(piece).not.toMatch(/www\./i);
        expect(piece).not.toContain("/me/applications");
        expect(piece).not.toContain(SITE_URL);
      }

      // Multipart toggle preserves exact-parity minimal HTML with escaping and zero links/tags
      expect(enMultipart.html).toContain('<!doctype html><html lang="en">');
      expect(enMultipart.html).toContain("Mochi &amp; Boba");
      expect(enMultipart.html).not.toMatch(
        /<(?:a|button|img|style|script|link|svg|iframe|div|hr|h1)\b/i,
      );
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
