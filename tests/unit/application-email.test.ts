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
  "https://script.google.com/macros/s/AKfycb_appEmailTest_043/exec";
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

  it("renders all five statuses in zh-TW and en with fixed unique subjects, no links/buttons/styles, exact HTML-text parity, and accurate manual path", () => {
    const zhSubjects = new Set<string>();
    const enSubjects = new Set<string>();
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
      const zhA = renderApplicationStatusEmail({
        locale: "zh-TW",
        context: { kind: "application_status", status, petName: "Mochi & Boba" },
      });
      const zhB = renderApplicationStatusEmail({
        locale: "zh-TW",
        context: { kind: "application_status", status, petName: "橘子" },
      });
      const enA = renderApplicationStatusEmail({
        locale: "en",
        context: { kind: "application_status", status, petName: "Mochi & Boba" },
      });
      const enB = renderApplicationStatusEmail({
        locale: "en",
        context: { kind: "application_status", status, petName: "Tofu" },
      });

      // Fixed subjects independent of pet name
      expect(zhA.subject).toBe(zhB.subject);
      expect(enA.subject).toBe(enB.subject);
      expect(zhA.subject.startsWith("浪抵家｜")).toBe(true);
      expect(enA.subject.startsWith("LangDiJia | ")).toBe(true);
      expect(zhA.subject).not.toContain("Mochi");
      expect(zhA.subject).not.toContain("橘子");
      expect(enA.subject).not.toContain("Mochi");
      expect(enA.subject).not.toContain("Tofu");
      zhSubjects.add(zhA.subject);
      enSubjects.add(enA.subject);

      // No applicationsUrl field returned
      expect("applicationsUrl" in zhA).toBe(false);
      expect("applicationsUrl" in enA).toBe(false);

      // Standard minimal HTML with lang and exact copy equivalence with plain text
      expect(zhA.html).toContain('<!doctype html><html lang="zh-Hant">');
      expect(enA.html).toContain('<!doctype html><html lang="en">');
      expect(extractHtmlParagraphs(zhA.html)).toEqual(zhA.text.split("\n\n"));
      expect(extractHtmlParagraphs(enA.html)).toEqual(enA.text.split("\n\n"));
      expect(zhA.html).toContain("Mochi &amp; Boba");
      expect(enA.html).toContain("Mochi &amp; Boba");

      // Zero links, URLs, buttons, styles, images, scripts, tracking, or cards
      for (const body of [zhA.text, zhA.html, enA.text, enA.html]) {
        expect(body).not.toMatch(/https?:\/\//i);
        expect(body).not.toMatch(/www\./i);
        expect(body).not.toContain("/me/applications");
        expect(body).not.toContain(SITE_URL);
      }
      for (const html of [zhA.html, enA.html]) {
        expect(html).not.toMatch(/<(?:a|button|img|style|script|link|svg|iframe|div|hr|h1)\b/i);
        expect(html).not.toMatch(/\b(?:href|src|style|class|id)=/i);
      }

      // No colons or semicolons in subjects, text, or visible HTML text
      const zhHtmlVisible = extractHtmlParagraphs(zhA.html).join(" ");
      const enHtmlVisible = extractHtmlParagraphs(enA.html).join(" ");
      for (const piece of [
        zhA.subject,
        enA.subject,
        zhA.text,
        enA.text,
        zhHtmlVisible,
        enHtmlVisible,
      ]) {
        expect(piece).not.toMatch(/[:：;；]/);
      }

      for (const label of forbiddenLabels) {
        expect(zhA.text).not.toContain(label);
        expect(zhA.html).not.toContain(label);
        expect(enA.text).not.toContain(label);
        expect(enA.html).not.toContain(label);
      }

      // Accurate manual path matching src/app/me/page.tsx line 29 and line 444
      expect(zhA.text).toContain("「我的帳戶」→「領養進度」");
      expect(enA.text).toContain("My account → Applications");

      // Concise 4-paragraph structure: greeting, status summary + next step, single neutral menu guide, sign-off
      expect(zhA.text.split("\n\n")).toHaveLength(4);
      expect(enA.text.split("\n\n")).toHaveLength(4);
      expect(zhA.text).toContain("Mochi & Boba");
      expect(zhA.text).toContain("浪抵家 領養關懷中心");
      expect(zhA.text).not.toContain("您對");
      expect(zhA.text).not.toContain("拒絕理由");
      expect(zhA.text).not.toContain("登入");
      expect(zhA.text).not.toContain("密碼");
      expect(enA.text).toContain("Mochi & Boba");
      expect(enA.text).toContain("LangDiJia Adoption Care");
      expect(enA.text).not.toMatch(/rejection reasons/i);
      expect(enA.text).not.toMatch(/\bsign in\b/i);
      expect(enA.text).not.toMatch(/\bpassword\b/i);
      expect(enA.text).not.toContain("submitted for");

      if (status === "IN_REVIEW") {
        expect(zhA.text).toContain(
          "送養方已開始審核您領養 Mochi & Boba 的申請。您目前不需要補充資料。",
        );
        expect(enA.text).toContain(
          "The rehoming party has started reviewing your application to adopt Mochi & Boba. No extra information is needed right now.",
        );
      }
      if (status === "NEED_INFO") {
        expect(zhA.text).toContain(
          "送養方需要更多資料才能繼續審核您領養 Mochi & Boba 的申請。請在申請頁查看補件說明並送出回覆。",
        );
        expect(enA.text).toContain(
          "The rehoming party needs more details to continue reviewing your application to adopt Mochi & Boba. Please check the application page and send your reply.",
        );
      }
      if (status === "HOME_VISIT") {
        expect(zhA.text).toContain(
          "您領養 Mochi & Boba 的申請已進入家訪階段，家訪時間仍待雙方確認。請與送養方確認方便的時段。",
        );
        expect(enA.text).toContain(
          "Your application to adopt Mochi & Boba has moved to the home visit stage. The time still needs to be confirmed with the rehoming party.",
        );
      }
      if (status === "APPROVED") {
        expect(zhA.text).toContain(
          "您領養 Mochi & Boba 的申請已獲核准，後續交接時間與方式仍待安排。請與送養方確認交接細節。",
        );
        expect(enA.text).toContain(
          "Your application to adopt Mochi & Boba has been approved. Handoff details still need to be arranged with the rehoming party.",
        );
      }
      if (status === "REJECTED") {
        expect(zhA.text).toContain(
          "謝謝您願意給 Mochi & Boba 一個家。很遺憾，這次申請未通過審核。您可以在申請頁查看審核結果。",
        );
        expect(enA.text).toContain(
          "Thank you for offering Mochi & Boba a home. Unfortunately, this application was not approved. You can view the review result on the application page.",
        );
      }
    }

    // All five statuses have distinct subjects in each locale
    expect(zhSubjects.size).toBe(5);
    expect(enSubjects.size).toBe(5);
  });

  it("sanitizes unsafe pet names (URLs, Chinese domains, phones, controls, HTML, headers) and uses smooth fallback phrasing", () => {
    const unsafeNames = [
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
      "範例.com/login",
      "xn--bcher-kva.example",
      "0912345678",
      "0912-345-678",
      "+886 912 345 678",
      "０９１２３４５６７８",
      "(02) 2345-6789",
      "tel:0912345678",
      "line:myid",
      "a".repeat(25) + ".com",
    ];
    for (const bad of unsafeNames) {
      for (const status of APPLICATION_EMAIL_STATUSES) {
        const zh = renderApplicationStatusEmail({
          locale: "zh-TW",
          context: { kind: "application_status", status, petName: bad },
        });
        const en = renderApplicationStatusEmail({
          locale: "en",
          context: { kind: "application_status", status, petName: bad },
        });
        expect(zh.subject).not.toContain("毛孩");
        expect(en.subject).not.toContain("the pet");
        expect(en.subject).not.toContain("your pet");
        if (status === "REJECTED") {
          expect(zh.text).toContain("謝謝您願意給 毛孩 一個家。");
          expect(en.text).toContain("Thank you for offering the pet a home.");
        } else {
          expect(zh.text).toContain("您領養 毛孩 的申請");
          expect(en.text).toMatch(/your application to adopt the pet/i);
        }
        expect(en.text).not.toMatch(/\byour pet\b/i);
        expect(en.html).not.toMatch(/\byour pet\b/i);
        expect(zh.html).not.toContain("<script>");
        expect(en.html).not.toContain("<script>");
        expect(zh.subject).not.toMatch(/[\r\n]/);
        expect(en.subject).not.toMatch(/[\r\n]/);
        expect(zh.text).not.toContain("evil@attacker.test");
        expect(zh.text).not.toContain("evil.test");
        expect(zh.text).not.toContain("0912");
        expect(zh.text).not.toContain("2345-6789");
        expect(zh.text).not.toContain("貓咪.台灣");
        expect(zh.text).not.toContain("測試。com");
        expect(en.text).not.toContain("evil@attacker.test");
        expect(en.text).not.toContain("evil.test");
        expect(en.text).not.toContain("0912");
        expect(en.text).not.toContain("2345-6789");
        expect(extractHtmlParagraphs(zh.html)).toEqual(zh.text.split("\n\n"));
        expect(extractHtmlParagraphs(en.html)).toEqual(en.text.split("\n\n"));
      }
    }
  });
});

describe("sendApplicationStatusEmail transport reuse", () => {
  it("signs payload, follows googleusercontent redirect, sends linkless equivalent content, and deduplicates concurrent calls via limiter", async () => {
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
      subject: string;
      text: string;
      html: string;
    };
    expect(parsedPayload.to).toBe(RECIPIENT);
    expect(parsedPayload.notificationId).toBe("n-app-1");
    expect(parsedPayload.subject).toBe("浪抵家｜領養申請進入家訪階段");
    expect(parsedPayload.text).toContain("豆花");
    expect(parsedPayload.text).toContain("「我的帳戶」→「領養進度」");
    expect(parsedPayload.text).not.toContain(SITE_URL);
    expect(parsedPayload.html).not.toContain("href=");
    expect(extractHtmlParagraphs(parsedPayload.html)).toEqual(
      parsedPayload.text.split("\n\n"),
    );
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
