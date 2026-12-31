import { describe, expect, it, vi } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";

vi.mock("../../src/app/me/notifications/actions", () => ({
  updateNotificationSettingsAction: vi.fn(async () => ({
    kind: "idle",
    code: "",
  })),
}));

vi.mock("../../src/app/me/notifications/notifications.module.css", () => ({
  default: new Proxy(
    {},
    {
      get: (_target, prop) => (typeof prop === "string" ? prop : ""),
    },
  ),
}));

import {
  NotificationSettings,
  type NotificationSettingsProps,
} from "../../src/app/me/notifications/NotificationSettings";

const SENDER_EMAIL = "langdijia.notify@gmail.com";

function makeProps(
  overrides: Partial<NotificationSettingsProps> = {},
): NotificationSettingsProps {
  return {
    en: false,
    isDemo: false,
    enabled: false,
    verified: false,
    emailChanged: false,
    verifiedDateText: null,
    eligible: true,
    ineligibleReason: null,
    emailMasked: "a***@example.tw",
    mailConfigured: true,
    activeChallenge: false,
    ...overrides,
  };
}

function countOccurrences(haystack: string, needle: string): number {
  return haystack.split(needle).length - 1;
}

describe("NotificationSettings delivery hint rendering", () => {
  it("renders Chinese verified hint with sender email, spam reminder, in-app progress, and bodyText class", () => {
    const html = renderToStaticMarkup(
      <NotificationSettings
        {...makeProps({
          en: false,
          enabled: true,
          verified: true,
          verifiedDateText: "2026-12-30",
        })}
      />,
    );

    expect(html).toContain(SENDER_EMAIL);
    expect(countOccurrences(html, SENDER_EMAIL)).toBe(1);
    expect(html).toContain(
      `<p class="bodyText metaText">若沒收到進度通知，請檢查垃圾郵件並核對寄件地址 ${SENDER_EMAIL}，也可隨時在站內查看領養進度。</p>`,
    );
    expect(html).not.toContain("未收到驗證碼");
    expect(html).not.toContain("已寄出");
    expect(html).not.toContain('role="alert"');
    expect(html).not.toContain('role="status"');
  });

  it("renders English verified hint without claiming an email was sent", () => {
    const html = renderToStaticMarkup(
      <NotificationSettings
        {...makeProps({
          en: true,
          enabled: true,
          verified: true,
          verifiedDateText: null,
        })}
      />,
    );

    expect(countOccurrences(html, SENDER_EMAIL)).toBe(1);
    expect(html).toContain(
      `<p class="bodyText metaText">If you miss a progress alert, check your spam folder and look for ${SENDER_EMAIL}. You can also check application updates anytime in the app.</p>`,
    );
    expect(html).not.toContain("verification code");
    expect(html).not.toContain("was sent");
  });

  it("renders Chinese default-unverified hint covering both verification code and progress alerts", () => {
    const html = renderToStaticMarkup(
      <NotificationSettings
        {...makeProps({
          en: false,
          enabled: true,
          verified: false,
        })}
      />,
    );

    expect(countOccurrences(html, SENDER_EMAIL)).toBe(1);
    expect(html).toContain(
      `<p class="bodyText metaText">若未收到驗證碼或進度通知，請檢查垃圾郵件並核對寄件地址 ${SENDER_EMAIL}，也可隨時在站內查看領養進度。</p>`,
    );
    expect(html).not.toContain("已寄出");
    expect(countOccurrences(html, "垃圾郵件")).toBe(1);
  });

  it("renders English default-unverified hint covering both verification code and progress alerts", () => {
    const html = renderToStaticMarkup(
      <NotificationSettings
        {...makeProps({
          en: true,
          enabled: true,
          verified: false,
        })}
      />,
    );

    expect(countOccurrences(html, SENDER_EMAIL)).toBe(1);
    expect(html).toContain(
      `<p class="bodyText metaText">If you do not receive a verification code or progress alerts, check your spam folder and look for ${SENDER_EMAIL}. You can also check application updates anytime in the app.</p>`,
    );
    expect(html).not.toContain("was sent");
    expect(countOccurrences(html, "spam folder")).toBe(1);
  });

  it("renders Chinese and English verification hints when disabled or email changed without claiming sent", () => {
    const zhHtml = renderToStaticMarkup(
      <NotificationSettings
        {...makeProps({
          en: false,
          enabled: false,
          verified: false,
          emailChanged: false,
        })}
      />,
    );
    expect(countOccurrences(zhHtml, SENDER_EMAIL)).toBe(1);
    expect(zhHtml).toContain(
      `<p class="bodyText metaText">若未收到驗證碼，請檢查垃圾郵件並核對寄件地址 ${SENDER_EMAIL}。</p>`,
    );
    expect(zhHtml).not.toContain("已寄出");

    const enHtml = renderToStaticMarkup(
      <NotificationSettings
        {...makeProps({
          en: true,
          enabled: false,
          verified: false,
          emailChanged: true,
        })}
      />,
    );
    expect(countOccurrences(enHtml, SENDER_EMAIL)).toBe(1);
    expect(enHtml).toContain(
      `<p class="bodyText metaText">If you do not receive a verification code, check your spam folder and look for ${SENDER_EMAIL}.</p>`,
    );
    expect(enHtml).not.toContain("was sent");
  });

  it("avoids duplicate spam folder reminder when activeChallenge is true and delivery hint is shown", () => {
    const zhHtml = renderToStaticMarkup(
      <NotificationSettings
        {...makeProps({
          en: false,
          enabled: false,
          verified: false,
          activeChallenge: true,
        })}
      />,
    );
    expect(countOccurrences(zhHtml, SENDER_EMAIL)).toBe(1);
    expect(countOccurrences(zhHtml, "垃圾")).toBe(1);
    expect(zhHtml).toContain("已有尚未過期的驗證碼，請輸入 6 位數字完成驗證。");

    const enHtml = renderToStaticMarkup(
      <NotificationSettings
        {...makeProps({
          en: true,
          enabled: false,
          verified: false,
          activeChallenge: true,
        })}
      />,
    );
    expect(countOccurrences(enHtml, SENDER_EMAIL)).toBe(1);
    expect(countOccurrences(enHtml, "spam folder")).toBe(1);
    expect(enHtml).toContain(
      "An active code is waiting. Enter the 6-digit code to finish verifying.",
    );
  });

  it("hides delivery hint for demo accounts, ineligible emails, and unconfigured mail environments", () => {
    const demoHtml = renderToStaticMarkup(
      <NotificationSettings {...makeProps({ isDemo: true, enabled: true, verified: true })} />,
    );
    expect(demoHtml).not.toContain(SENDER_EMAIL);
    expect(demoHtml).not.toContain("垃圾郵件");

    const ineligibleHtml = renderToStaticMarkup(
      <NotificationSettings
        {...makeProps({
          eligible: false,
          ineligibleReason: "excluded_domain",
          enabled: false,
          verified: false,
        })}
      />,
    );
    expect(ineligibleHtml).not.toContain(SENDER_EMAIL);
    expect(ineligibleHtml).not.toContain("垃圾郵件");

    const unconfiguredHtml = renderToStaticMarkup(
      <NotificationSettings
        {...makeProps({
          mailConfigured: false,
          enabled: false,
          verified: false,
          activeChallenge: true,
        })}
      />,
    );
    expect(unconfiguredHtml).not.toContain(SENDER_EMAIL);
    expect(unconfiguredHtml).toContain(
      "已有尚未過期的驗證碼，請查看收件匣或垃圾信件匣。",
    );
  });
});
