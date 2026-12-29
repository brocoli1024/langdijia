import { test, expect, type Page } from "@playwright/test";

const REHOMER_EMAIL = "e2e-handoff-rehomer@example.test";
const ADOPTER_EMAIL = "e2e-handoff-adopter@example.test";
const APPLICATION_ID = "e2e-handoff-application";
const PET_NAME = "柚糖（E2E 交接測試）";
const HANDOFF_MESSAGE = "請記得攜帶硬式外出籠，我們約在一號出口見。";
const HANDOFF_LOCATION = "捷運科技大樓站 1 號出口（E2E 測試地點）";

function earlierTodayTaipeiLocal(nowMs = Date.now()): string {
  const taipeiOffsetMs = 8 * 3_600_000;
  const nowTaipei = new Date(nowMs + taipeiOffsetMs);
  const startOfDayTaipeiMs = Date.UTC(
    nowTaipei.getUTCFullYear(),
    nowTaipei.getUTCMonth(),
    nowTaipei.getUTCDate(),
  );
  // Pick 1 hour earlier, clamped to 00:00 of the current Taipei day so it stays today and <= now.
  const targetMs = Math.max(
    startOfDayTaipeiMs,
    nowTaipei.getTime() - 3_600_000,
  );
  return new Date(targetMs).toISOString().slice(0, 16);
}

async function loginToMe(page: Page, email: string) {
  await page.goto("/auth/login");
  await page.locator("[name=email]").fill(email);
  await page.locator("[name=password]").fill("Passw0rd!demo");
  await page.locator("form button").click();
  await page.waitForURL((url) => url.pathname === "/me");
}

test("member rehoming handoff coordinates across two isolated accounts and starts 3 follow-ups", async ({
  browser,
}) => {
  const rehomerCtx = await browser.newContext();
  const adopterCtx = await browser.newContext();
  try {
    const rehomerPage = await rehomerCtx.newPage();
    const adopterPage = await adopterCtx.newPage();

    // Rehomer navigates: /me -> 我的送養 -> 案件
    await loginToMe(rehomerPage, REHOMER_EMAIL);
    await rehomerPage
      .getByRole("link", { name: /我的送養|My rehoming listings/ })
      .click();
    await rehomerPage.waitForURL((url) => url.pathname === "/rehome");
    await rehomerPage
      .getByRole("link", {
        name: /安排交接與訊息|Coordinate handoff and messages/,
      })
      .click();
    await rehomerPage.waitForURL(
      (url) => url.pathname === `/rehome/applications/${APPLICATION_ID}`,
    );
    await expect(rehomerPage.getByRole("heading", { level: 1 })).toContainText(
      PET_NAME,
    );

    const rehomerPanel = rehomerPage.locator(`#handoff-${APPLICATION_ID}`);
    await expect(rehomerPanel).toBeVisible();

    // Adopter opens /me/applications and cannot confirm before scheduling.
    await loginToMe(adopterPage, ADOPTER_EMAIL);
    await adopterPage.goto("/me/applications");
    const adopterPanel = adopterPage.locator(`#handoff-${APPLICATION_ID}`);
    await expect(adopterPanel).toBeVisible();
    await expect(
      adopterPanel.getByRole("button", {
        name: /確認已完成實際交接|Confirm handoff completed/,
      }),
    ).toBeDisabled();

    // Rehomer leaves an in-app message and schedules handoff for earlier today (Taipei time).
    await rehomerPanel.locator('textarea[name="message"]').fill(HANDOFF_MESSAGE);
    await rehomerPanel
      .getByRole("button", { name: /送出訊息|Send message/ })
      .click();
    await expect(rehomerPanel.getByRole("status")).toContainText(
      /訊息已傳送給對方。|Message sent./,
    );
    await expect(rehomerPanel).toContainText(HANDOFF_MESSAGE);

    const scheduledLocal = earlierTodayTaipeiLocal();
    await rehomerPanel
      .locator('input[name="scheduledAt"]')
      .fill(scheduledLocal);
    await rehomerPanel.locator('input[name="location"]').fill(HANDOFF_LOCATION);
    await rehomerPanel
      .getByRole("button", { name: /安排交接時間地點|Set schedule/ })
      .click();
    await expect(rehomerPanel.getByRole("status")).toContainText(
      /已更新交接時間與地點|Handoff time and place updated/,
    );
    await expect(rehomerPanel).toContainText(HANDOFF_LOCATION);

    // Adopter reloads, sees message and location, and confirms first.
    await adopterPage.reload();
    await expect(adopterPanel).toContainText(HANDOFF_MESSAGE);
    await expect(adopterPanel).toContainText(HANDOFF_LOCATION);
    const adopterConfirmBtn = adopterPanel.getByRole("button", {
      name: /確認已完成實際交接|Confirm handoff completed/,
    });
    await expect(adopterConfirmBtn).toBeEnabled();
    await adopterConfirmBtn.click();
    await adopterPage.waitForURL(
      (url) =>
        url.pathname === "/me/applications" &&
        url.searchParams.get("handoff") === "confirmed" &&
        url.searchParams.get("case") === APPLICATION_ID,
    );
    await expect(adopterPanel.getByRole("status")).toContainText(
      /已記錄你的確認|Your confirmation is saved/,
    );
    await expect(adopterPanel).toContainText(/領養人已確認|Adopter confirmed/);
    await expect(adopterPanel).toContainText(/送養人尚未確認|Rehomer pending/);

    // Rehomer reloads, sees adopter confirmation, confirms handoff, and sees completed status + 3 follow-up periods.
    await rehomerPage.reload();
    await expect(rehomerPanel).toContainText(/領養人已確認|Adopter confirmed/);
    const rehomerConfirmBtn = rehomerPanel.getByRole("button", {
      name: /確認已完成實際交接|Confirm handoff completed/,
    });
    await expect(rehomerConfirmBtn).toBeEnabled();
    await rehomerConfirmBtn.click();
    await rehomerPage.waitForURL(
      (url) =>
        url.pathname === `/rehome/applications/${APPLICATION_ID}` &&
        url.searchParams.get("handoff") === "completed",
    );
    await expect(rehomerPage.getByRole("heading", { level: 1 })).toContainText(
      /已完成交接|Handed off/,
    );
    await expect(rehomerPanel).toContainText(/交接紀錄|Handoff record/);
    await expect(rehomerPanel).toContainText(/送養人已確認|Rehomer confirmed/);
    await expect(rehomerPanel).toContainText(/領養人已確認|Adopter confirmed/);

    const followups = rehomerPage.locator(".followup-track-item");
    await expect(followups).toHaveCount(3);
    await expect(followups.nth(0)).toContainText(/第 1 期回報|Check-in 1/);
    await expect(followups.nth(1)).toContainText(/第 2 期回報|Check-in 2/);
    await expect(followups.nth(2)).toContainText(/第 3 期回報|Check-in 3/);

    // Adopter keeps the original confirmed URL, reloads, and sees completed status without waiting text.
    await adopterPage.reload();
    await expect(adopterPage).toHaveURL(
      (url) =>
        url.pathname === "/me/applications" &&
        url.searchParams.get("handoff") === "confirmed" &&
        url.searchParams.get("case") === APPLICATION_ID,
    );
    await expect(adopterPanel).toContainText(/交接紀錄|Handoff record/);
    await expect(adopterPanel.getByRole("status")).toContainText(
      /雙方已確認完成交接|Both sides confirmed the handoff/,
    );
    await expect(adopterPanel).not.toContainText(
      /待對方確認|Waiting for the other party|已記錄你的確認|Your confirmation is saved|雙方需重新確認|Both sides must confirm again/,
    );
    await expect(
      adopterPage.getByRole("link", {
        name: /前往領養旅程|Open adoption journey/,
      }),
    ).toBeVisible();
  } finally {
    await rehomerCtx.close();
    await adopterCtx.close();
  }
});
