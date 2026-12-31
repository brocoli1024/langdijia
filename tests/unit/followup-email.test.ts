import { afterEach, describe, expect, it, vi } from "vitest";
import { createHmac } from "node:crypto";
import { mkdtemp, readdir, readFile, rm } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import {
  buildSignedGasRequest,
  createFollowupEmailLimiter,
  escapeHtml,
  formatTaipeiDate,
  GAS_MIN_START_INTERVAL_MS,
  isEligibleFollowupRecipient,
  parseGasSharedSecret,
  parseGasWebAppUrl,
  parseGoogleContentRedirectUrl,
  parsePlainEmail,
  parseTrustedHttpsOrigin,
  readFollowupEmailConfig,
  renderFollowupReminderEmail,
  resolveTrustedSiteOrigin,
  sanitizePetNameForEmail,
  sendFollowupReminderEmail,
  type FollowupEmailLimiter,
  type FollowupEmailWarning,
  type FollowupReminderEmailContext,
} from "../../src/server/adoption/followup-email";

const mockFindUnique = vi.fn();
vi.mock("../../src/server/db", () => ({
  db: {
    notification: {
      findUnique: (...args: unknown[]) => mockFindUnique(...args),
    },
  },
}));

import { mail } from "../../src/server/adoption/mail";

const FAKE_GAS_URL =
  "https://script.google.com/macros/s/AKfycb_testDeploy-020/exec";
const FAKE_SECRET =
  "0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef";
const GOOGLE_ECHO_URL =
  "https://script.googleusercontent.com/macros/echo?user_content_key=secret-token&lib=mock-lib";
const SITE_URL = "https://adopt-shelter.tw";
const RECIPIENT = "member@care-home.tw";
const FIXED_NOW = 1_772_382_600_000;

const baseContext: FollowupReminderEmailContext = {
  kind: "followup_reminder",
  followupId: "fu-020",
  petName: "橘子",
  sequence: 1,
  dueAt: new Date("2026-03-01T16:30:00Z"),
};

const readyConfig = {
  status: "ready" as const,
  webAppUrl: FAKE_GAS_URL,
  sharedSecret: FAKE_SECRET,
  siteOrigin: SITE_URL,
};

const tempDirs: string[] = [];

async function makeTempDataDir() {
  const dir = await mkdtemp(path.join(os.tmpdir(), "ldj-followup-mail-"));
  tempDirs.push(dir);
  return dir;
}

function redirectResponse(location = GOOGLE_ECHO_URL, status = 302) {
  return new Response(null, {
    status,
    headers: { Location: location },
  });
}

function okJsonResponse(id = "note-ok", duplicate = false) {
  return new Response(JSON.stringify({ ok: true, id, duplicate }), {
    status: 200,
    headers: { "Content-Type": "application/json" },
  });
}

function makeNoWaitLimiter() {
  return createFollowupEmailLimiter({ minIntervalMs: 0 });
}

function makeFakeClockLimiter(minIntervalMs = GAS_MIN_START_INTERVAL_MS) {
  let currentTime = FIXED_NOW;
  const sleeps: number[] = [];
  const limiter = createFollowupEmailLimiter({
    minIntervalMs,
    now: () => currentTime,
    sleep: async (ms) => {
      sleeps.push(ms);
      currentTime += ms;
    },
  });
  return {
    limiter,
    sleeps,
    now: () => currentTime,
    advance: (ms: number) => {
      currentTime += ms;
    },
  };
}

function countOccurrences(haystack: string, needle: string): number {
  if (!needle) return 0;
  return haystack.split(needle).length - 1;
}

afterEach(async () => {
  mockFindUnique.mockReset();
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  while (tempDirs.length > 0) {
    const dir = tempDirs.pop();
    if (dir) await rm(dir, { recursive: true, force: true });
  }
});

describe("followup email config & validators", () => {
  it("requires both GAS_WEB_APP_URL and 64-hex GAS_SHARED_SECRET, plus a valid https origin", () => {
    expect(readFollowupEmailConfig({})).toEqual({ status: "unconfigured" });
    expect(readFollowupEmailConfig({ GAS_WEB_APP_URL: FAKE_GAS_URL })).toEqual({
      status: "unconfigured",
    });
    expect(readFollowupEmailConfig({ GAS_SHARED_SECRET: FAKE_SECRET })).toEqual(
      { status: "unconfigured" },
    );
    expect(
      readFollowupEmailConfig({
        GAS_WEB_APP_URL: "https://example.com/macros/s/abc/exec",
        GAS_SHARED_SECRET: FAKE_SECRET,
        NEXT_PUBLIC_SITE_URL: SITE_URL,
      }),
    ).toEqual({ status: "invalid_gas_url" });
    expect(
      readFollowupEmailConfig({
        GAS_WEB_APP_URL: FAKE_GAS_URL,
        GAS_SHARED_SECRET: "not-64-hex",
        NEXT_PUBLIC_SITE_URL: SITE_URL,
      }),
    ).toEqual({ status: "invalid_gas_secret" });
    expect(
      readFollowupEmailConfig({
        GAS_WEB_APP_URL: FAKE_GAS_URL,
        GAS_SHARED_SECRET: FAKE_SECRET,
      }),
    ).toEqual({ status: "invalid_site_url" });
    expect(
      readFollowupEmailConfig({
        GAS_WEB_APP_URL: FAKE_GAS_URL,
        GAS_SHARED_SECRET: FAKE_SECRET,
        NEXT_PUBLIC_SITE_URL: "  ",
        RENDER_EXTERNAL_URL: "https://langdijia.onrender.com/",
      }),
    ).toEqual({
      status: "ready",
      webAppUrl: FAKE_GAS_URL,
      sharedSecret: FAKE_SECRET,
      siteOrigin: "https://langdijia.onrender.com",
    });
    expect(
      resolveTrustedSiteOrigin({
        NEXT_PUBLIC_SITE_URL: "http://insecure.tw",
        RENDER_EXTERNAL_URL: "https://langdijia.onrender.com",
      }),
    ).toBeNull();
  });

  it("validates GAS web app URLs, shared secrets, and ContentService redirect URLs strictly", () => {
    expect(parseGasWebAppUrl(` ${FAKE_GAS_URL} `)).toBe(FAKE_GAS_URL);
    for (const invalid of [
      "http://script.google.com/macros/s/abc_123/exec",
      "https://user:pass@script.google.com/macros/s/abc_123/exec",
      "https://script.google.com/macros/s/abc_123/exec/",
      "https://script.google.com/macros/s/abc_123/exec?x=1",
      "https://script.google.com/macros/s/abc_123/exec#h",
      "https://script.google.com/macros/s/abc_123/dev",
      "https://script.google.com/macros/s/abc/extra/exec",
      "https://script.google.com/macros/s//exec",
      "https://script.google.com.evil.com/macros/s/abc/exec",
      "https://script.google.com/macros/s/abc.def/exec",
      `${FAKE_GAS_URL}\r\nX-Test: 1`,
    ]) {
      expect(parseGasWebAppUrl(invalid), invalid).toBeNull();
    }

    expect(parseGasSharedSecret(FAKE_SECRET)).toBe(FAKE_SECRET);
    expect(parseGasSharedSecret(FAKE_SECRET.toUpperCase())).toBe(
      FAKE_SECRET.toUpperCase(),
    );
    for (const invalid of [
      FAKE_SECRET.slice(0, 63),
      `${FAKE_SECRET}a`,
      `${FAKE_SECRET.slice(0, 63)}g`,
      `${FAKE_SECRET.slice(0, 32)} ${FAKE_SECRET.slice(33)}`,
      `${FAKE_SECRET}\n`,
    ]) {
      expect(parseGasSharedSecret(invalid), invalid).toBeNull();
    }

    expect(parseGoogleContentRedirectUrl(GOOGLE_ECHO_URL)).toBe(
      GOOGLE_ECHO_URL,
    );
    for (const invalid of [
      null,
      "",
      "http://script.googleusercontent.com/macros/echo?x=1",
      "https://user:pass@script.googleusercontent.com/macros/echo?x=1",
      "https://@script.googleusercontent.com/macros/echo?x=1",
      "https://script.googleusercontent.com:443/macros/echo?x=1",
      "https://script.googleusercontent.com.evil.tw/macros/echo?x=1",
      "https://evil.tw/macros/echo?x=1",
      "https://script.googleusercontent.com\\@evil.tw/echo",
      "https://script.googleusercontent.com/macros/echo\r\nX: 1",
    ]) {
      expect(parseGoogleContentRedirectUrl(invalid), String(invalid)).toBeNull();
    }
  });

  it("rejects unsafe site URLs and non-plain email addresses", () => {
    for (const invalid of [
      "http://adopt-shelter.tw",
      "https://user:pass@adopt-shelter.tw",
      "https://@adopt-shelter.tw",
      "https://adopt-shelter.tw/me/followups",
      "https://adopt-shelter.tw//",
      "https://adopt-shelter.tw?x=1",
      "https://adopt-shelter.tw?",
      "https://adopt-shelter.tw#frag",
      "https://adopt-shelter.tw#",
      "https://evil.tw\\@adopt-shelter.tw",
      "https://adopt-shelter.tw\r\nX-Test: 1",
    ]) {
      expect(parseTrustedHttpsOrigin(invalid), invalid).toBeNull();
    }
    expect(parseTrustedHttpsOrigin("https://adopt-shelter.tw:8443/")).toBe(
      "https://adopt-shelter.tw:8443",
    );

    for (const invalid of [
      "Name <a@b.tw>",
      "a@b.tw, c@d.tw",
      "a@b.tw\r\nBcc: x@y.tw",
      "a..b@b.tw",
      "a@localhost",
      "not-an-email",
    ]) {
      expect(parsePlainEmail(invalid), invalid).toBeNull();
    }
    expect(parsePlainEmail("  User@Care-Home.TW ")).toBe("User@care-home.tw");
  });

  it("excludes demo, suspended, invalid, and example.com/net/org recipients", () => {
    expect(
      isEligibleFollowupRecipient({
        email: RECIPIENT,
        locale: "zh-TW",
        isDemo: true,
        suspendedAt: null,
      }),
    ).toEqual({ ok: false, reason: "demo_user" });
    expect(
      isEligibleFollowupRecipient({
        email: RECIPIENT,
        locale: "zh-TW",
        isDemo: false,
        suspendedAt: new Date("2026-01-01T00:00:00Z"),
      }),
    ).toEqual({ ok: false, reason: "suspended_user" });
    expect(
      isEligibleFollowupRecipient({
        email: "Bad <member@care-home.tw>",
        locale: "zh-TW",
        isDemo: false,
        suspendedAt: null,
      }),
    ).toEqual({ ok: false, reason: "invalid_recipient" });
    for (const blocked of [
      "a@example.com",
      "a@EXAMPLE.NET",
      "a@example.org",
      "a@sub.example.com",
    ]) {
      expect(
        isEligibleFollowupRecipient({
          email: blocked,
          locale: "zh-TW",
          isDemo: false,
          suspendedAt: null,
        }),
      ).toEqual({ ok: false, reason: "excluded_domain" });
    }
    expect(
      isEligibleFollowupRecipient({
        email: "owner@myexample.com",
        locale: "zh-TW",
        isDemo: false,
        suspendedAt: null,
      }),
    ).toEqual({ ok: true, email: "owner@myexample.com" });
  });
});

describe("followup email rendering & Taipei date", () => {
  it("formats Taipei dates across UTC midnight and renders bilingual stage-specific content with a single trusted link", () => {
    expect(formatTaipeiDate(new Date("2026-03-01T16:30:00Z"))).toBe(
      "2026-03-02",
    );
    const zh = renderFollowupReminderEmail({
      siteOrigin: SITE_URL,
      locale: "zh-TW",
      context: { ...baseContext, sequence: 2 },
    });
    expect(zh.subject).toContain("浪抵家");
    expect(zh.subject).toContain("橘子");
    expect(zh.subject).toContain("第 2 期");
    expect(zh.html).toContain("橘子");
    expect(zh.html).toContain(
      "轉眼滿一個月了，橘子的生活作息、互動與健康狀況穩定嗎？有沒有想一起確認的事？",
    );
    expect(zh.html).toContain("第 2 期（第 1 個月）");
    expect(zh.html).toContain("滿一個月");
    expect(zh.html).toContain("2026-03-02");
    expect(zh.html).toContain("台北時間");
    expect(zh.html).toContain("收信原因");
    expect(zh.html).toContain("手動操作路徑");
    expect(zh.html).toContain("忽略本信");
    expect(zh.text).toContain(
      "轉眼滿一個月了，橘子的生活作息、互動與健康狀況穩定嗎？有沒有想一起確認的事？",
    );
    expect(zh.text).toContain("滿一個月");
    expect(zh.text).not.toContain("橘子 ");
    expect(zh.html).not.toContain("橘子 ");
    expect(zh.text).toContain("2026-03-02");
    expect(zh.text).toContain("收信原因");
    expect(zh.text).toContain("手動操作路徑");
    expect(zh.text).toContain("忽略本信");
    expect(zh.text).not.toContain(RECIPIENT);
    expect(zh.html).not.toContain(RECIPIENT);
    const expectedUrl = `${SITE_URL}/me/followups#report-fu-020`;
    expect(zh.reportUrl).toBe(expectedUrl);
    expect(countOccurrences(zh.text, expectedUrl)).toBe(1);
    expect(countOccurrences(zh.html, escapeHtml(expectedUrl))).toBe(1);
    const zhLinks = [...zh.html.matchAll(/href="([^"]+)"/g)].map((m) => m[1]);
    expect(zhLinks).toEqual([expectedUrl]);

    const zh1 = renderFollowupReminderEmail({
      siteOrigin: SITE_URL,
      locale: "zh-TW",
      context: { ...baseContext, sequence: 1 },
    });
    expect(zh1.text).toContain("第一週");
    expect(zh1.text).toContain(
      "到新家的第一週，橘子適應得還好嗎？吃飯和睡覺都習慣了嗎？",
    );
    expect(zh1.html).toContain(
      "到新家的第一週，橘子適應得還好嗎？吃飯和睡覺都習慣了嗎？",
    );
    expect(zh1.text).not.toContain("橘子 ");
    expect(zh1.html).not.toContain("橘子 ");

    const zh3 = renderFollowupReminderEmail({
      siteOrigin: SITE_URL,
      locale: "zh-TW",
      context: { ...baseContext, sequence: 3 },
    });
    expect(zh3.text).toContain(
      "三個月過去了，橘子最近的精神、食慾與日常相處還好嗎？歡迎分享這段時間的小變化。",
    );
    expect(zh3.html).toContain(
      "三個月過去了，橘子最近的精神、食慾與日常相處還好嗎？歡迎分享這段時間的小變化。",
    );
    expect(zh3.text).not.toContain("橘子 ");
    expect(zh3.html).not.toContain("橘子 ");

    const en = renderFollowupReminderEmail({
      siteOrigin: SITE_URL,
      locale: "en",
      context: { ...baseContext, sequence: 3 },
    });
    expect(en.subject).toContain("LangDiJia");
    expect(en.subject).toContain("橘子");
    expect(en.subject).toContain("check-in 3");
    expect(en.html).toContain("Check-in 3 (Month 3)");
    expect(en.html).toContain("Three months in");
    expect(en.html).toContain("2026-03-02");
    expect(en.html).toContain("Taipei time");
    expect(en.html).toContain("Submit check-in");
    expect(en.html).toContain("Why you received this email");
    expect(en.html).toContain(
      "Manual path: Sign in to LangDiJia → My account → Post-adoption check-ins.",
    );
    expect(en.html).not.toContain("Me → Follow-ups");
    expect(en.html).toContain("ignore this email");
    expect(en.text).toContain("Three months in");
    expect(en.text).toContain("Why you received this email");
    expect(en.text).toContain(
      "Manual path: Sign in to LangDiJia → My account → Post-adoption check-ins.",
    );
    expect(en.text).not.toContain("Me → Follow-ups");
    expect(en.text).toContain("ignore this email");
    expect(countOccurrences(en.text, expectedUrl)).toBe(1);
    expect(countOccurrences(en.html, escapeHtml(expectedUrl))).toBe(1);
    const enLinks = [...en.html.matchAll(/href="([^"]+)"/g)].map((m) => m[1]);
    expect(enLinks).toEqual([expectedUrl]);

    const en1 = renderFollowupReminderEmail({
      siteOrigin: SITE_URL,
      locale: "en",
      context: { ...baseContext, sequence: 1 },
    });
    expect(en1.text).toContain("first week");
    const en2 = renderFollowupReminderEmail({
      siteOrigin: SITE_URL,
      locale: "en",
      context: { ...baseContext, sequence: 2 },
    });
    expect(en2.text).toContain("One month in");
  });

  it("sanitizes unsafe pet names to fallbacks, truncates long names, escapes HTML, and encodes followup IDs", () => {
    for (const unsafe of [
      "",
      "   ",
      '<script>alert("x")</script>\r\nBcc: evil@attacker.tw',
      "橘子\nBcc: evil@attacker.tw",
      "橘子\r",
      "橘子\u0000",
      "橘子\u202e",
      "橘子\u200b",
      "https://evil.tw/phish",
      "http://evil.tw",
      "www.evil.tw",
      "evil.tw",
      "bit.ly/abc",
      "javascript:alert(1)",
      "user@evil.tw",
      "Bcc: evil@attacker.tw",
      "Subject: fake",
      "橘子' onclick='alert(1)",
      "ｈｔｔｐｓ：／／ｅｖｉｌ．ｔｗ",
      "＜img src=x onerror=alert(1)＞",
    ]) {
      expect(sanitizePetNameForEmail(unsafe, false), unsafe).toBe("毛孩");
      expect(sanitizePetNameForEmail(unsafe, true), unsafe).toBe("your pet");
    }

    expect(sanitizePetNameForEmail("Mr. Mochi", true)).toBe("Mr. Mochi");
    expect(Array.from(sanitizePetNameForEmail("🐶".repeat(30), true))).toHaveLength(
      24,
    );

    const maliciousRendered = renderFollowupReminderEmail({
      siteOrigin: SITE_URL,
      locale: "zh-TW",
      context: {
        kind: "followup_reminder",
        followupId: 'fu/1 "a"&b',
        petName: '<script>alert("x")</script>\r\nBcc: evil@attacker.tw',
        sequence: 1,
        dueAt: new Date("2026-03-01T16:30:00Z"),
      },
    });
    expect(maliciousRendered.subject).toContain("毛孩");
    expect(maliciousRendered.subject).not.toMatch(/[\r\n]/);
    expect(maliciousRendered.subject).not.toContain("Bcc:");
    expect(maliciousRendered.html).not.toContain("<script>");
    expect(maliciousRendered.html).not.toContain("evil@attacker.tw");
    expect(maliciousRendered.text).not.toContain("Bcc:");
    expect(maliciousRendered.text).not.toContain("\r");
    expect(maliciousRendered.reportUrl).toBe(
      `${SITE_URL}/me/followups#report-${encodeURIComponent('fu/1 "a"&b')}`,
    );
    const escapedReportUrl = escapeHtml(maliciousRendered.reportUrl);
    expect(countOccurrences(maliciousRendered.text, maliciousRendered.reportUrl)).toBe(1);
    expect(countOccurrences(maliciousRendered.html, escapedReportUrl)).toBe(1);
    expect(maliciousRendered.html).toContain(
      `href="${SITE_URL}/me/followups#report-fu%2F1%20%22a%22%26b"`,
    );

    const benignEscaped = renderFollowupReminderEmail({
      siteOrigin: SITE_URL,
      locale: "en",
      context: {
        ...baseContext,
        petName: 'Ben & Jerry\'s "Cat"',
      },
    });
    expect(benignEscaped.html).toContain(
      "Ben &amp; Jerry&#39;s &quot;Cat&quot;",
    );
  });

  it("signs UTF-8 payload JSON with HMAC-SHA256 hex without including the secret", () => {
    const signed = buildSignedGasRequest(
      {
        ts: FIXED_NOW,
        notificationId: "note-sign-1",
        to: RECIPIENT,
        subject: "浪抵家：第 1 期",
        text: "橘子近況",
        html: "<p>橘子近況</p>",
      },
      FAKE_SECRET,
    );
    const expected = createHmac("sha256", FAKE_SECRET)
      .update(signed.payload, "utf8")
      .digest("hex");
    expect(signed.signature).toBe(expected);
    expect(signed.body).not.toContain(FAKE_SECRET);
    expect(JSON.parse(signed.body)).toEqual({
      payload: signed.payload,
      signature: expected,
    });
  });
});

describe("sendFollowupReminderEmail GAS transport, redirect & retry", () => {
  it("POSTs signed JSON with manual redirect, follows 302/303 to googleusercontent with clean GET, and verifies JSON ok", async () => {
    for (const status of [302, 303] as const) {
      const fetchMock = vi
        .fn<typeof fetch>()
        .mockResolvedValueOnce(redirectResponse(GOOGLE_ECHO_URL, status))
        .mockResolvedValueOnce(okJsonResponse(`note-${status}`));
      const warnings: FollowupEmailWarning[] = [];

      const result = await sendFollowupReminderEmail({
        config: readyConfig,
        notificationId: `note-${status}`,
        user: {
          email: RECIPIENT,
          locale: "zh-TW",
          isDemo: false,
          suspendedAt: null,
        },
        context: baseContext,
        fetchImpl: fetchMock,
        now: () => FIXED_NOW,
        limiter: makeNoWaitLimiter(),
        onWarn: (w) => warnings.push(w),
      });

      expect(result).toEqual({ ok: true, id: `note-${status}`, attempts: 1 });
      expect(warnings).toEqual([]);
      expect(fetchMock).toHaveBeenCalledTimes(2);

      const [postUrl, postInit] = fetchMock.mock.calls[0];
      expect(postUrl).toBe(FAKE_GAS_URL);
      expect(postInit?.method).toBe("POST");
      expect(postInit?.redirect).toBe("manual");
      expect(postInit?.signal).toBeInstanceOf(AbortSignal);
      const postHeaders = postInit?.headers as Record<string, string>;
      expect(postHeaders.Authorization).toBeUndefined();
      const postBodyText = String(postInit?.body);
      expect(postBodyText).not.toContain(FAKE_SECRET);
      const envelope = JSON.parse(postBodyText) as {
        payload: string;
        signature: string;
      };
      const expectedSig = createHmac("sha256", FAKE_SECRET)
        .update(envelope.payload, "utf8")
        .digest("hex");
      expect(envelope.signature).toBe(expectedSig);
      const parsedPayload = JSON.parse(envelope.payload);
      expect(parsedPayload.ts).toBe(FIXED_NOW);
      expect(parsedPayload.notificationId).toBe(`note-${status}`);
      expect(parsedPayload.to).toBe(RECIPIENT);
      expect(parsedPayload.html).toContain("橘子");
      expect(parsedPayload.text).toContain("2026-03-02");

      const [getUrl, getInit] = fetchMock.mock.calls[1];
      expect(getUrl).toBe(GOOGLE_ECHO_URL);
      expect(getInit?.method).toBe("GET");
      expect(getInit?.redirect).toBe("error");
      expect(getInit?.body).toBeUndefined();
      expect(getInit?.headers).toBeUndefined();
      expect(getInit?.signal).toBe(postInit?.signal);
    }
  });

  it("retries once with the exact same signed request on transient 5xx, 429, timeout, and network errors", async () => {
    for (const [label, firstAttempt] of [
      ["500", async () => new Response("secret-server-err", { status: 500 })],
      ["429", async () => new Response("rate-limited", { status: 429 })],
      [
        "timeout",
        async () => {
          const err = new Error(`timeout ${FAKE_SECRET}`);
          err.name = "TimeoutError";
          throw err;
        },
      ],
      [
        "network",
        async () => {
          throw new TypeError(`fetch failed ${RECIPIENT}`);
        },
      ],
    ] as const) {
      const fetchMock = vi
        .fn<typeof fetch>()
        .mockImplementationOnce(firstAttempt)
        .mockResolvedValueOnce(redirectResponse())
        .mockResolvedValueOnce(okJsonResponse(`note-${label}`));
      const result = await sendFollowupReminderEmail({
        config: readyConfig,
        notificationId: `note-${label}`,
        user: {
          email: RECIPIENT,
          locale: "en",
          isDemo: false,
          suspendedAt: null,
        },
        context: baseContext,
        fetchImpl: fetchMock,
        now: () => FIXED_NOW,
        sleep: async () => {},
        limiter: makeNoWaitLimiter(),
        onWarn: () => {},
      });
      expect(result, label).toEqual({
        ok: true,
        id: `note-${label}`,
        attempts: 2,
      });
      expect(fetchMock, label).toHaveBeenCalledTimes(3);
      expect(fetchMock.mock.calls[1][1]?.body).toBe(
        fetchMock.mock.calls[0][1]?.body,
      );
    }
  });

  it("rejects unsafe redirects, bridge failures, 4xx, and invalid JSON without retrying or leaking secrets", async () => {
    const cases = [
      {
        name: "redirect_wrong_host",
        setup: (m: ReturnType<typeof vi.fn<typeof fetch>>) =>
          m.mockResolvedValueOnce(
            redirectResponse("https://evil.tw/steal?k=1", 302),
          ),
        reason: "redirect",
        status: 302,
      },
      {
        name: "redirect_userinfo",
        setup: (m: ReturnType<typeof vi.fn<typeof fetch>>) =>
          m.mockResolvedValueOnce(
            redirectResponse(
              "https://u:p@script.googleusercontent.com/macros/echo?x=1",
              302,
            ),
          ),
        reason: "redirect",
        status: 302,
      },
      {
        name: "redirect_307",
        setup: (m: ReturnType<typeof vi.fn<typeof fetch>>) =>
          m.mockResolvedValueOnce(redirectResponse(GOOGLE_ECHO_URL, 307)),
        reason: "redirect",
        status: 307,
      },
      {
        name: "redirect_chain_on_get",
        setup: (m: ReturnType<typeof vi.fn<typeof fetch>>) =>
          m
            .mockResolvedValueOnce(redirectResponse(GOOGLE_ECHO_URL, 302))
            .mockResolvedValueOnce(redirectResponse(GOOGLE_ECHO_URL, 302)),
        reason: "redirect",
        status: 302,
      },
      {
        name: "bridge_ok_false",
        setup: (m: ReturnType<typeof vi.fn<typeof fetch>>) =>
          m.mockResolvedValueOnce(redirectResponse()).mockResolvedValueOnce(
            new Response(
              JSON.stringify({
                ok: false,
                error: `quota_exceeded ${FAKE_SECRET} ${RECIPIENT}`,
              }),
              { status: 200 },
            ),
          ),
        reason: "bridge_rejected",
        status: 200,
      },
      {
        name: "invalid_json",
        setup: (m: ReturnType<typeof vi.fn<typeof fetch>>) =>
          m
            .mockResolvedValueOnce(redirectResponse())
            .mockResolvedValueOnce(new Response("<html>login</html>", { status: 200 })),
        reason: "invalid_json",
        status: 200,
      },
      {
        name: "http_400",
        setup: (m: ReturnType<typeof vi.fn<typeof fetch>>) =>
          m.mockResolvedValueOnce(
            new Response(`bad ${FAKE_SECRET} ${RECIPIENT}`, { status: 400 }),
          ),
        reason: "http_4xx",
        status: 400,
      },
    ] as const;

    for (const c of cases) {
      const fetchMock = vi.fn<typeof fetch>();
      c.setup(fetchMock);
      const warnings: FollowupEmailWarning[] = [];
      const result = await sendFollowupReminderEmail({
        config: readyConfig,
        notificationId: "note-fail",
        user: {
          email: RECIPIENT,
          locale: "zh-TW",
          isDemo: false,
          suspendedAt: null,
        },
        context: baseContext,
        fetchImpl: fetchMock,
        now: () => FIXED_NOW,
        limiter: makeNoWaitLimiter(),
        onWarn: (w) => warnings.push(w),
      });
      expect(result, c.name).toEqual({
        ok: false,
        skipped: false,
        reason: c.reason,
        status: c.status,
        attempts: 1,
      });
      const serialized = JSON.stringify(warnings);
      expect(serialized).not.toContain(FAKE_SECRET);
      expect(serialized).not.toContain(FAKE_GAS_URL);
      expect(serialized).not.toContain(GOOGLE_ECHO_URL);
      expect(serialized).not.toContain(RECIPIENT);
      expect(serialized).not.toContain("橘子");
      expect(serialized).not.toContain("fu-020");
    }
  });

  it("does not retry 429 when Retry-After exceeds 3 seconds and emits a sanitized warning", async () => {
    const fetchMock = vi.fn<typeof fetch>().mockResolvedValue(
      new Response(`rate-limited ${FAKE_SECRET} ${RECIPIENT}`, {
        status: 429,
        headers: { "Retry-After": "60" },
      }),
    );
    const warnings: FollowupEmailWarning[] = [];
    const result = await sendFollowupReminderEmail({
      config: readyConfig,
      notificationId: "note-429-long",
      user: {
        email: RECIPIENT,
        locale: "zh-TW",
        isDemo: false,
        suspendedAt: null,
      },
      context: baseContext,
      fetchImpl: fetchMock,
      now: () => FIXED_NOW,
      sleep: async () => {},
      limiter: makeNoWaitLimiter(),
      onWarn: (w) => warnings.push(w),
    });

    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(result).toEqual({
      ok: false,
      skipped: false,
      reason: "http_429",
      status: 429,
      attempts: 1,
    });
    expect(warnings).toEqual([
      {
        event: "followup_email_failed",
        reason: "http_429",
        status: 429,
        attempts: 1,
      },
    ]);
  });
});

describe("followup email throttling & concurrent coalescing", () => {
  it("defaults to a 3000ms start interval and enforces it across concurrent calls without blocking on earlier HTTP duration", async () => {
    const defaultLimiter = createFollowupEmailLimiter();
    expect(defaultLimiter.minIntervalMs).toBe(3_000);

    const clock = makeFakeClockLimiter();
    const startTimes: number[] = [];
    let releaseFirstResponse!: () => void;
    const firstResponseGate = new Promise<void>((resolve) => {
      releaseFirstResponse = resolve;
    });

    const fetchMock = vi.fn<typeof fetch>(async (_url, init) => {
      if (init?.method === "POST") {
        startTimes.push(clock.now());
        if (startTimes.length === 1) {
          await firstResponseGate;
        }
        return redirectResponse();
      }
      return okJsonResponse("ok");
    });

    const p1 = sendFollowupReminderEmail({
      config: readyConfig,
      notificationId: "n-throttle-1",
      user: {
        email: "one@care-home.tw",
        locale: "zh-TW",
        isDemo: false,
        suspendedAt: null,
      },
      context: baseContext,
      fetchImpl: fetchMock,
      now: clock.now,
      limiter: clock.limiter,
      onWarn: () => {},
    });
    const p2 = sendFollowupReminderEmail({
      config: readyConfig,
      notificationId: "n-throttle-2",
      user: {
        email: "two@care-home.tw",
        locale: "en",
        isDemo: false,
        suspendedAt: null,
      },
      context: baseContext,
      fetchImpl: fetchMock,
      now: clock.now,
      limiter: clock.limiter,
      onWarn: () => {},
    });
    const p3 = sendFollowupReminderEmail({
      config: readyConfig,
      notificationId: "n-throttle-3",
      user: {
        email: "three@care-home.tw",
        locale: "zh-TW",
        isDemo: false,
        suspendedAt: null,
      },
      context: baseContext,
      fetchImpl: fetchMock,
      now: clock.now,
      limiter: clock.limiter,
      onWarn: () => {},
    });

    // Wait for p2 and p3 to finish even while p1's HTTP response is still pending
    const [r2, r3] = await Promise.all([p2, p3]);
    expect(r2.ok).toBe(true);
    expect(r3.ok).toBe(true);
    expect(startTimes).toEqual([
      FIXED_NOW,
      FIXED_NOW + 3_000,
      FIXED_NOW + 6_000,
    ]);
    expect(clock.sleeps).toEqual([3_000, 3_000]);

    releaseFirstResponse();
    const r1 = await p1;
    expect(r1.ok).toBe(true);

    // After idle gap >= 3s, next call starts immediately without extra sleep
    clock.advance(3_500);
    const r4 = await sendFollowupReminderEmail({
      config: readyConfig,
      notificationId: "n-throttle-4",
      user: {
        email: "four@care-home.tw",
        locale: "zh-TW",
        isDemo: false,
        suspendedAt: null,
      },
      context: baseContext,
      fetchImpl: fetchMock,
      now: clock.now,
      limiter: clock.limiter,
      onWarn: () => {},
    });
    expect(r4.ok).toBe(true);
    expect(startTimes[3]).toBe(FIXED_NOW + 9_500);
    expect(clock.sleeps).toEqual([3_000, 3_000]);
  });

  it("coalesces concurrent calls with the same notificationId without affecting other recipients and cleans up after success or failure", async () => {
    const clock = makeFakeClockLimiter();
    let releaseShared!: () => void;
    const sharedGate = new Promise<void>((resolve) => {
      releaseShared = resolve;
    });
    let postCalls = 0;
    const sentTo: string[] = [];

    const fetchMock = vi.fn<typeof fetch>(async (_url, init) => {
      if (init?.method === "POST") {
        postCalls += 1;
        const envelope = JSON.parse(String(init.body)) as { payload: string };
        const parsed = JSON.parse(envelope.payload) as {
          notificationId: string;
          to: string;
        };
        sentTo.push(`${parsed.notificationId}:${parsed.to}`);
        if (parsed.notificationId === "n-coalesce-1") {
          await sharedGate;
        }
        return redirectResponse();
      }
      return okJsonResponse("coalesced");
    });

    const dupA = sendFollowupReminderEmail({
      config: readyConfig,
      notificationId: "n-coalesce-1",
      user: {
        email: "alice@care-home.tw",
        locale: "zh-TW",
        isDemo: false,
        suspendedAt: null,
      },
      context: baseContext,
      fetchImpl: fetchMock,
      now: clock.now,
      limiter: clock.limiter,
      onWarn: () => {},
    });
    const dupB = sendFollowupReminderEmail({
      config: readyConfig,
      notificationId: "n-coalesce-1",
      user: {
        email: "alice@care-home.tw",
        locale: "zh-TW",
        isDemo: false,
        suspendedAt: null,
      },
      context: baseContext,
      fetchImpl: fetchMock,
      now: clock.now,
      limiter: clock.limiter,
      onWarn: () => {},
    });
    const other = sendFollowupReminderEmail({
      config: readyConfig,
      notificationId: "n-other-1",
      user: {
        email: "bob@care-home.tw",
        locale: "en",
        isDemo: false,
        suspendedAt: null,
      },
      context: baseContext,
      fetchImpl: fetchMock,
      now: clock.now,
      limiter: clock.limiter,
      onWarn: () => {},
    });

    const otherResult = await other;
    expect(otherResult).toEqual({ ok: true, id: "coalesced", attempts: 1 });
    releaseShared();
    const [resA, resB] = await Promise.all([dupA, dupB]);
    expect(resA).toEqual({ ok: true, id: "coalesced", attempts: 1 });
    expect(resB).toEqual({ ok: true, id: "coalesced", attempts: 1 });
    expect(postCalls).toBe(2);
    expect(sentTo).toEqual([
      "n-coalesce-1:alice@care-home.tw",
      "n-other-1:bob@care-home.tw",
    ]);
    // Duplicate did not reserve an extra throttle slot
    expect(clock.sleeps).toEqual([3_000]);

    // After failure, in-flight map is cleaned up so a later call runs again
    const failFetch = vi
      .fn<typeof fetch>()
      .mockResolvedValueOnce(new Response("bad", { status: 400 }))
      .mockResolvedValueOnce(redirectResponse())
      .mockResolvedValueOnce(okJsonResponse("recovered"));
    const failRes = await sendFollowupReminderEmail({
      config: readyConfig,
      notificationId: "n-recover-1",
      user: {
        email: RECIPIENT,
        locale: "zh-TW",
        isDemo: false,
        suspendedAt: null,
      },
      context: baseContext,
      fetchImpl: failFetch,
      now: clock.now,
      limiter: clock.limiter,
      onWarn: () => {},
    });
    expect(failRes.ok).toBe(false);
    const recoverRes = await sendFollowupReminderEmail({
      config: readyConfig,
      notificationId: "n-recover-1",
      user: {
        email: RECIPIENT,
        locale: "zh-TW",
        isDemo: false,
        suspendedAt: null,
      },
      context: baseContext,
      fetchImpl: failFetch,
      now: clock.now,
      limiter: clock.limiter,
      onWarn: () => {},
    });
    expect(recoverRes).toEqual({ ok: true, id: "recovered", attempts: 1 });
    expect(failFetch).toHaveBeenCalledTimes(3);

    // Rejected promise inside limiter also cleans up properly
    const throwingLimiter = makeNoWaitLimiter();
    await expect(
      throwingLimiter.run("n-err", async () => {
        throw new Error("boom");
      }),
    ).rejects.toThrow("boom");
    await expect(
      throwingLimiter.run("n-err", async () => "ok"),
    ).resolves.toBe("ok");
  });

  it("handles early wake retries and frozen clocks without hanging, and skips invalid recipients before throttling", async () => {
    let time = 100;
    const sleeps: number[] = [];
    const earlyLimiter = createFollowupEmailLimiter({
      minIntervalMs: 3_000,
      now: () => time,
      sleep: async (ms) => {
        sleeps.push(ms);
        // Simulate waking 1ms early on the first sleep
        time += ms === 3_000 ? 2_999 : ms;
      },
    });
    await earlyLimiter.run("e1", async () => "ok");
    await earlyLimiter.run("e2", async () => "ok");
    expect(sleeps).toEqual([3_000, 1]);
    expect(time).toBe(3_100);

    // Frozen clock must not infinite-loop
    const frozenSleeps: number[] = [];
    const frozenLimiter = createFollowupEmailLimiter({
      minIntervalMs: 3_000,
      now: () => 500,
      sleep: async (ms) => {
        frozenSleeps.push(ms);
      },
    });
    await frozenLimiter.run("f1", async () => "ok");
    await frozenLimiter.run("f2", async () => "ok");
    expect(frozenSleeps).toEqual([3_000]);

    // Skipped recipients do not call limiter.run
    let spyLimiterCalls = 0;
    const spyLimiter: FollowupEmailLimiter = {
      minIntervalMs: 3_000,
      run<T>(_id: string, task: () => Promise<T>): Promise<T> {
        spyLimiterCalls += 1;
        return task();
      },
    };
    const skipped = await sendFollowupReminderEmail({
      config: readyConfig,
      notificationId: "n-skip-demo",
      user: {
        email: RECIPIENT,
        locale: "zh-TW",
        isDemo: true,
        suspendedAt: null,
      },
      context: baseContext,
      limiter: spyLimiter,
      onWarn: () => {},
    });
    expect(skipped).toEqual({
      ok: false,
      skipped: true,
      reason: "demo_user",
    });
    expect(spyLimiterCalls).toBe(0);
  });
});

describe("mail.deliver routing & outbox contract", () => {
  it("keeps simulated outbox when unconfigured or when no followup context is passed", async () => {
    const dir = await makeTempDataDir();
    vi.stubEnv("PAW_DATA_DIR", dir);
    vi.stubEnv("GAS_WEB_APP_URL", "");
    vi.stubEnv("GAS_SHARED_SECRET", "");
    const fetchMock = vi.fn<typeof fetch>();
    vi.stubGlobal("fetch", fetchMock);

    mockFindUnique.mockResolvedValue({
      id: "n-unconfigured",
      title: "毛孩近況回報提醒 / Adoption check-in",
      message: "Check-in 1 is due.",
      user: {
        email: "adopter@example.com",
        locale: "zh-TW",
        isDemo: true,
        suspendedAt: null,
      },
    });
    await mail.deliver("n-unconfigured", baseContext);
    expect(fetchMock).not.toHaveBeenCalled();
    const outboxUnconf = JSON.parse(
      await readFile(path.join(dir, "outbox", "n-unconfigured.json"), "utf8"),
    );
    expect(outboxUnconf.to).toBe("adopter@example.com");

    // Even when GAS IS configured, calling mail.deliver(id) without context stays on outbox
    vi.stubEnv("GAS_WEB_APP_URL", FAKE_GAS_URL);
    vi.stubEnv("GAS_SHARED_SECRET", FAKE_SECRET);
    vi.stubEnv("NEXT_PUBLIC_SITE_URL", SITE_URL);
    mockFindUnique.mockResolvedValue({
      id: "n-generic",
      title: "毛孩近況回報提醒 / Adoption check-in",
      message: "Should still use outbox without explicit context.",
      user: {
        email: RECIPIENT,
        locale: "zh-TW",
        isDemo: false,
        suspendedAt: null,
      },
    });
    await mail.deliver("n-generic");
    expect(fetchMock).not.toHaveBeenCalled();
    const outboxGeneric = JSON.parse(
      await readFile(path.join(dir, "outbox", "n-generic.json"), "utf8"),
    );
    expect(outboxGeneric.to).toBe(RECIPIENT);
  });

  it("does not write outbox when GAS is active (both success and failure)", async () => {
    const dir = await makeTempDataDir();
    vi.stubEnv("PAW_DATA_DIR", dir);
    vi.stubEnv("GAS_WEB_APP_URL", FAKE_GAS_URL);
    vi.stubEnv("GAS_SHARED_SECRET", FAKE_SECRET);
    vi.stubEnv("NEXT_PUBLIC_SITE_URL", SITE_URL);
    vi.spyOn(console, "warn").mockImplementation(() => {});

    const fetchMock = vi
      .fn<typeof fetch>()
      .mockResolvedValueOnce(redirectResponse())
      .mockResolvedValueOnce(okJsonResponse("n-real-1"))
      .mockResolvedValueOnce(new Response("err", { status: 502 }))
      .mockResolvedValueOnce(new Response("err", { status: 502 }));
    vi.stubGlobal("fetch", fetchMock);

    mockFindUnique.mockResolvedValue({
      id: "n-real-1",
      title: "毛孩近況回報提醒 / Adoption check-in",
      message: "body",
      user: {
        email: RECIPIENT,
        locale: "zh-TW",
        isDemo: false,
        suspendedAt: null,
      },
    });
    await mail.deliver("n-real-1", baseContext);
    await mail.deliver("n-real-1", baseContext);
    expect(fetchMock).toHaveBeenCalledTimes(4);
    await expect(readdir(path.join(dir, "outbox"))).rejects.toMatchObject({
      code: "ENOENT",
    });
  });

  it("skips excluded recipients and invalid site URLs or GAS config without fetch or outbox", async () => {
    const dir = await makeTempDataDir();
    vi.stubEnv("PAW_DATA_DIR", dir);
    vi.stubEnv("GAS_WEB_APP_URL", FAKE_GAS_URL);
    vi.stubEnv("GAS_SHARED_SECRET", FAKE_SECRET);
    vi.stubEnv("NEXT_PUBLIC_SITE_URL", "");
    vi.stubEnv("RENDER_EXTERNAL_URL", "");
    const warnSpy = vi.spyOn(console, "warn").mockImplementation(() => {});
    const fetchMock = vi.fn<typeof fetch>();
    vi.stubGlobal("fetch", fetchMock);

    mockFindUnique.mockResolvedValue({
      id: "n-no-url",
      title: "t",
      message: "m",
      user: {
        email: RECIPIENT,
        locale: "zh-TW",
        isDemo: false,
        suspendedAt: null,
      },
    });
    await mail.deliver("n-no-url", baseContext);
    expect(fetchMock).not.toHaveBeenCalled();
    expect(warnSpy).toHaveBeenCalledTimes(1);
    expect(String(warnSpy.mock.calls[0][0])).toContain("invalid_site_url");

    vi.stubEnv("NEXT_PUBLIC_SITE_URL", SITE_URL);
    mockFindUnique.mockResolvedValue({
      id: "n-demo",
      title: "t",
      message: "m",
      user: {
        email: "demo@example.org",
        locale: "zh-TW",
        isDemo: true,
        suspendedAt: null,
      },
    });
    await mail.deliver("n-demo", baseContext);
    expect(fetchMock).not.toHaveBeenCalled();
    await expect(readdir(path.join(dir, "outbox"))).rejects.toMatchObject({
      code: "ENOENT",
    });
  });
});
