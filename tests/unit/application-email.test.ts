import { afterEach, describe, expect, it, vi } from "vitest";
import { createHmac } from "node:crypto";
import {
  APPLICATION_EMAIL_STATUSES,
  isApplicationEmailStatus,
  isValidApplicationStatusContext,
  renderApplicationStatusEmail,
  sendApplicationStatusEmail,
  type ApplicationEmailStatus,
} from "../../src/server/adoption/application-email";
import {
  createFollowupEmailLimiter,
  type GasEmailWarning,
} from "../../src/server/adoption/followup-email";

const FAKE_GAS_URL =
  "https://script.google.com/macros/s/AKfycb_appEmailTest_041/exec";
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
  isDemo: false,
  suspendedAt: null,
};

function countOccurrences(haystack: string, needle: string): number {
  return haystack.split(needle).length - 1;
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
  vi.restoreAllMocks();
});

describe("application status email validation & rendering", () => {
  it("accepts only the five review statuses", () => {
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

  it("renders all five statuses in zh-TW and en with concise shared copy, no colons/semicolons, single safe link, and accurate states", () => {
    const expectedUrl = `${SITE_URL}/me/applications`;
    const forbiddenLabels = [
      "為保護隱私",
      "下一步",
      "手動操作路徑",
      "收信原因",
      "Next step",
      "Manual path",
      "Why you received this email",
      "For your privacy",
    ];
    for (const status of APPLICATION_EMAIL_STATUSES) {
      const zh = renderApplicationStatusEmail({
        siteOrigin: SITE_URL,
        locale: "zh-TW",
        context: { kind: "application_status", status, petName: "Mochi & Boba" },
      });
      const en = renderApplicationStatusEmail({
        siteOrigin: SITE_URL,
        locale: "en",
        context: { kind: "application_status", status, petName: "Mochi & Boba" },
      });

      expect(zh.applicationsUrl).toBe(expectedUrl);
      expect(en.applicationsUrl).toBe(expectedUrl);
      expect(countOccurrences(zh.text, expectedUrl)).toBe(1);
      expect(countOccurrences(zh.html, `href="${expectedUrl}"`)).toBe(1);
      expect(countOccurrences(en.text, expectedUrl)).toBe(1);
      expect(countOccurrences(en.html, `href="${expectedUrl}"`)).toBe(1);
      expect(zh.html).toContain('lang="zh-Hant"');
      expect(en.html).toContain('lang="en"');
      expect(zh.html).toContain("Mochi &amp; Boba");
      expect(en.html).toContain("Mochi &amp; Boba");
      expect(zh.subject.startsWith("浪抵家｜")).toBe(true);
      expect(en.subject.startsWith("LangDiJia | ")).toBe(true);

      const zhTextNoUrl = zh.text.replace(expectedUrl, "");
      const enTextNoUrl = en.text.replace(expectedUrl, "");
      const zhHtmlVisible = zh.html.replace(/<[^>]+>/g, " ").replaceAll("&amp;", "&");
      const enHtmlVisible = en.html.replace(/<[^>]+>/g, " ").replaceAll("&amp;", "&");

      for (const piece of [
        zh.subject,
        en.subject,
        zhTextNoUrl,
        enTextNoUrl,
        zhHtmlVisible,
        enHtmlVisible,
      ]) {
        expect(piece).not.toMatch(/[:：;；]/);
      }

      for (const label of forbiddenLabels) {
        expect(zh.text).not.toContain(label);
        expect(zh.html).not.toContain(label);
        expect(en.text).not.toContain(label);
        expect(en.html).not.toContain(label);
      }

      expect(zh.text).toContain("若無法開啟連結");
      expect(zh.html).toContain("若無法開啟連結");
      expect(zh.text).toContain("因為您的領養申請有新進度");
      expect(zh.html).toContain("因為您的領養申請有新進度");
      expect(zh.text).toContain("不會附上審核備註、拒絕理由、聯絡資料或問卷內容");
      expect(en.text).toContain("If the link does not open");
      expect(en.html).toContain("If the link does not open");
      expect(en.text).toContain("because your adoption application has an update");
      expect(en.html).toContain("because your adoption application has an update");
      expect(en.text).toContain("stay inside your account");

      if (status === "HOME_VISIT") {
        expect(zh.text).toContain("家訪日期仍待雙方確認");
        expect(en.text).toContain("visit date still needs to be confirmed");
      }
      if (status === "APPROVED") {
        expect(zh.text).toContain("後續交接時間與方式仍待安排");
        expect(en.text).toContain("Handoff details still need to be arranged");
      }
      if (status === "REJECTED") {
        expect(zh.text).toContain("未通過審核");
        expect(zh.text).toContain("可至站內查看");
        expect(en.text).toContain("was not approved this time");
        expect(en.text).toContain("inside your account");
      }
    }
  });

  it("sanitizes unsafe pet names, prevents HTML or header injection, and uses smooth English fallback phrasing across all statuses", () => {
    const unsafeNames = [
      "",
      "Mimi\r\nBcc: evil@attacker.test",
      "<script>alert(1)</script>",
      "Visit https://evil.test/login",
      "owner@evil.test",
      "Cat\u202Eevil",
    ];
    for (const bad of unsafeNames) {
      for (const status of APPLICATION_EMAIL_STATUSES) {
        const zh = renderApplicationStatusEmail({
          siteOrigin: SITE_URL,
          locale: "zh-TW",
          context: { kind: "application_status", status, petName: bad },
        });
        const en = renderApplicationStatusEmail({
          siteOrigin: SITE_URL,
          locale: "en",
          context: { kind: "application_status", status, petName: bad },
        });
        expect(zh.subject).toContain("毛孩");
        expect(en.subject).toContain("for your pet");
        expect(en.subject).not.toMatch(/your your pet/i);
        expect(en.subject).not.toMatch(/your pet adoption application/i);
        expect(en.text).toContain("for your pet");
        expect(en.text).not.toMatch(/your your pet/i);
        expect(en.text).not.toMatch(/your pet adoption application/i);
        expect(en.html).not.toMatch(/your your pet/i);
        expect(en.html).not.toMatch(/your pet adoption application/i);
        expect(zh.html).not.toContain("<script>");
        expect(en.html).not.toContain("<script>");
        expect(zh.subject).not.toMatch(/[\r\n]/);
        expect(en.subject).not.toMatch(/[\r\n]/);
        expect(zh.text).not.toContain("evil@attacker.test");
        expect(zh.text).not.toContain("evil.test");
        expect(en.text).not.toContain("evil@attacker.test");
        expect(en.text).not.toContain("evil.test");
      }
    }
  });
});

describe("sendApplicationStatusEmail transport reuse", () => {
  it("signs payload, follows googleusercontent redirect, and deduplicates concurrent calls via limiter", async () => {
    const warnings: GasEmailWarning[] = [];
    const fetchMock = vi
      .fn<typeof fetch>()
      .mockResolvedValueOnce(redirectResponse())
      .mockResolvedValueOnce(okJsonResponse("n-app-1"));

    const limiter = createFollowupEmailLimiter({ minIntervalMs: 0 });
    const opts = {
      config: readyConfig,
      notificationId: "n-app-1",
      user: baseUser,
      context: {
        kind: "application_status" as const,
        status: "HOME_VISIT" as const,
        petName: "豆花",
      },
      fetchImpl: fetchMock,
      now: () => FIXED_NOW,
      limiter,
      onWarn: (w: GasEmailWarning) => warnings.push(w),
    };

    const [r1, r2] = await Promise.all([
      sendApplicationStatusEmail(opts),
      sendApplicationStatusEmail(opts),
    ]);
    expect(r1).toEqual({ ok: true, id: "n-app-1", attempts: 1 });
    expect(r2).toEqual({ ok: true, id: "n-app-1", attempts: 1 });
    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(warnings).toEqual([]);

    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toBe(FAKE_GAS_URL);
    expect(init?.redirect).toBe("manual");
    const body = JSON.parse(String(init?.body)) as {
      payload: string;
      signature: string;
    };
    const expectedSig = createHmac("sha256", FAKE_SECRET)
      .update(body.payload, "utf8")
      .digest("hex");
    expect(body.signature).toBe(expectedSig);
    const parsedPayload = JSON.parse(body.payload) as {
      to: string;
      notificationId: string;
      text: string;
      html: string;
    };
    expect(parsedPayload.to).toBe(RECIPIENT);
    expect(parsedPayload.notificationId).toBe("n-app-1");
    expect(parsedPayload.text).toContain(`${SITE_URL}/me/applications`);
    expect(parsedPayload.html).toContain(`href="${SITE_URL}/me/applications"`);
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
    expect(warnings).toEqual([
      {
        event: "application_email_failed",
        reason: "bridge_rejected",
        status: 200,
        attempts: 1,
      },
    ]);
    const serialized = JSON.stringify(warnings);
    expect(serialized).not.toContain(FAKE_SECRET);
    expect(serialized).not.toContain(RECIPIENT);
    expect(serialized).not.toContain("秘密毛孩名");
    expect(serialized).not.toContain(FAKE_GAS_URL);
  });
});
