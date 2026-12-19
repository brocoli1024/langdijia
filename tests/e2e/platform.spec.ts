import { expect, test, type Page, type Response } from "@playwright/test";

const DEMO_PASSWORD = "Passw0rd!demo";

test.use({ actionTimeout: 10_000 });

test.beforeEach(({ baseURL }) => {
  expect(baseURL, "E2E baseURL must be set").toBeTruthy();
  const parsed = new URL(baseURL!);
  expect(
    ["localhost", "127.0.0.1"],
    `Refusing to run E2E against non-local host: ${parsed.hostname}`,
  ).toContain(parsed.hostname);
});

async function login(page: Page, email: string, password = DEMO_PASSWORD) {
  await page.goto("/auth/login");
  await page.locator('input[name="email"]').fill(email);
  await page.locator('input[name="password"]').fill(password);
  await page.getByRole("button", { name: "登入", exact: true }).click();
}

async function expectNotFoundPage(page: Page, response: Response | null) {
  expect([200, 404]).toContain(response?.status());
  await expect(
    page
      .getByRole("heading", { name: "404" })
      .or(page.getByText(/This page could not be found|找不到頁面/i))
      .first(),
  ).toBeVisible();
}

test.describe("Platform operations (ops-011)", () => {
  test("enforces role permissions, read-only adoption oversight, and mobile layout", async ({
    browser,
    baseURL,
  }) => {
    const guestCtx = await browser.newContext({ baseURL });
    const guestPage = await guestCtx.newPage();
    await guestPage.goto("/admin/ops");
    await expect(guestPage).toHaveURL(/\/auth\/login/);
    await guestCtx.close();

    const adopterCtx = await browser.newContext({ baseURL });
    const adopterPage = await adopterCtx.newPage();
    await login(adopterPage, "adopter@example.com");
    await expect(adopterPage).toHaveURL(/\/me/);
    const adopterRes = await adopterPage.goto("/admin/ops");
    await expectNotFoundPage(adopterPage, adopterRes);
    await expect(
      adopterPage.getByRole("heading", { name: "平台營運控制台" }),
    ).toHaveCount(0);
    await adopterCtx.close();

    const staffCtx = await browser.newContext({ baseURL });
    const staffPage = await staffCtx.newPage();
    await login(staffPage, "staff@example.com");
    await expect(staffPage).toHaveURL(/\/shelter/);
    const staffRes = await staffPage.goto("/admin/ops");
    await expectNotFoundPage(staffPage, staffRes);
    await expect(
      staffPage.getByRole("heading", { name: "平台營運控制台" }),
    ).toHaveCount(0);
    await staffCtx.close();

    const adminCtx = await browser.newContext({ baseURL });
    const adminPage = await adminCtx.newPage();
    await login(adminPage, "admin@example.com");
    await expect(adminPage).toHaveURL(/\/admin/);
    await expect(adminPage.locator("h2#ops-summary-heading")).toHaveText(
      "全站營運摘要",
    );
    await expect(
      adminPage.getByText(/分母（非草稿且非撤回申請）/),
    ).toBeVisible();

    // Admin cannot access shelter staff decision routes
    const shelterRes = await adminPage.goto("/shelter/applications");
    await expectNotFoundPage(adminPage, shelterRes);

    // AC5: Cross-shelter adoption view is strictly read-only and clarifies reference score
    await adminPage.goto("/admin/ops?tab=adoptions");
    await expect(
      adminPage.getByRole("link", { name: "跨所領養（唯讀）", exact: true }),
    ).toHaveAttribute("aria-current", "page");
    await expect(adminPage.locator('[role="note"]')).toContainText(
      "跨所唯讀監控",
    );
    await expect(adminPage.locator('[role="note"]')).toContainText("僅供參考");
    await expect(
      adminPage
        .locator("article")
        .getByText("低分或風險標記", { exact: true }),
    ).toBeVisible();
    await expect(
      adminPage.getByRole("button", { name: /核准|Approve|婉拒|Reject/ }),
    ).toHaveCount(0);

    // Mobile viewport check (390px) for /admin and /admin/ops
    await adminPage.setViewportSize({ width: 390, height: 844 });
    await adminPage.goto("/admin");
    await expect(adminPage.locator("h2#ops-summary-heading")).toBeVisible();
    const adminOverflow = await adminPage.evaluate(
      () =>
        document.documentElement.scrollWidth -
        document.documentElement.clientWidth,
    );
    expect(adminOverflow).toBeLessThanOrEqual(2);

    await adminPage.goto("/admin/ops?tab=health");
    await expect(
      adminPage.getByRole("heading", { name: "平台營運控制台", exact: true }),
    ).toBeVisible();
    const opsOverflow = await adminPage.evaluate(
      () =>
        document.documentElement.scrollWidth -
        document.documentElement.clientWidth,
    );
    expect(opsOverflow).toBeLessThanOrEqual(2);

    await adminCtx.close();
  });

  test("AC2, AC3 & AC4: member suspension, physical shelter CRUD/toggle, and pet takedown roundtrip", async ({
    browser,
    baseURL,
  }) => {
    const adminCtx = await browser.newContext({ baseURL });
    const adminPage = await adminCtx.newPage();
    await login(adminPage, "admin@example.com");
    await expect(adminPage).toHaveURL(/\/admin/);

    // AC2: Suspend demo-adopter, verify login blocked, then restore (even if assertions fail)
    await adminPage.goto("/admin/ops?tab=members&q=adopter@example.com");
    const memberCard = adminPage
      .locator("article")
      .filter({ hasText: "adopter@example.com" })
      .first();
    await expect(memberCard).toBeVisible();
    await memberCard.locator('input[name="reason"]').fill("E2E 停權驗證測試");
    await memberCard.locator('input[name="confirm"]').check();
    let adopterRestored = false;
    await memberCard
      .getByRole("button", { name: "停權此會員", exact: true })
      .click();
    try {
      await expect(adminPage).toHaveURL(/ok=MEMBER_SUSPENDED/);
      await expect(adminPage.locator('[role="status"]')).toContainText(
        "已停權該會員",
      );

      // Suspended user cannot log in
      const suspendedCtx = await browser.newContext({ baseURL });
      try {
        const suspendedPage = await suspendedCtx.newPage();
        await login(suspendedPage, "adopter@example.com");
        await expect(suspendedPage).toHaveURL(/\/auth\/login\?error=1/);
        await expect(
          suspendedPage.locator('main [role="alert"]'),
        ).toContainText("登入失敗");
      } finally {
        await suspendedCtx.close();
      }
    } finally {
      await adminPage.goto("/admin/ops?tab=members&q=adopter@example.com");
      const suspendedCard = adminPage
        .locator("article")
        .filter({ hasText: "adopter@example.com" })
        .first();
      const restoreButton = suspendedCard.getByRole("button", {
        name: "恢復會員權限",
        exact: true,
      });
      if (await restoreButton.isVisible()) {
        await suspendedCard
          .locator('input[name="reason"]')
          .fill("E2E 恢復權限");
        await suspendedCard.locator('input[name="confirm"]').check();
        await restoreButton.click();
        await expect(adminPage).toHaveURL(/ok=MEMBER_RESTORED/);
        adopterRestored = true;
      }
    }
    expect(adopterRestored).toBe(true);

    // Restored user can log in again
    const restoredCtx = await browser.newContext({ baseURL });
    try {
      const restoredPage = await restoredCtx.newPage();
      await login(restoredPage, "adopter@example.com");
      await expect(restoredPage).toHaveURL(/\/me/);
    } finally {
      await restoredCtx.close();
    }

    // AC3: Create, edit, disable, and restore a virtual test physical shelter
    const testShelterName = `E2E 測試收容所 ${Date.now()}`;
    await adminPage.goto("/admin/ops?tab=shelters");
    const createShelterCard = adminPage
      .locator("article")
      .filter({ hasText: "新增實體收容所" })
      .first();
    await createShelterCard
      .locator('input[name="name"]')
      .fill(testShelterName);
    await createShelterCard.locator('input[name="city"]').fill("新北市");
    await createShelterCard.locator('input[name="district"]').fill("板橋區");
    await createShelterCard
      .locator('input[name="contactEmail"]')
      .fill("e2e-shelter@example.com");
    await createShelterCard
      .locator('input[name="phone"]')
      .fill("02-2960-1234");
    await createShelterCard
      .locator('textarea[name="description"]')
      .fill("E2E 自動化測試實體收容所初始簡介。");
    await createShelterCard
      .getByRole("button", { name: "新增收容所", exact: true })
      .click();
    await expect(adminPage).toHaveURL(/ok=SHELTER_CREATED/);

    const shelterSearchUrl = `/admin/ops?tab=shelters&q=${encodeURIComponent(testShelterName)}`;
    await adminPage.goto(shelterSearchUrl);
    const createdShelterCard = adminPage
      .locator("article")
      .filter({ hasText: testShelterName })
      .first();
    await expect(createdShelterCard).toBeVisible();

    // Edit shelter inside nested <details>
    await createdShelterCard
      .locator("summary", { hasText: "編輯收容所資料" })
      .click();
    const editDetails = createdShelterCard.locator("details");
    await editDetails.locator('input[name="phone"]').fill("02-2960-5678");
    await editDetails
      .locator('textarea[name="description"]')
      .fill("E2E 已更新實體收容所簡介。");
    await editDetails
      .getByRole("button", { name: "儲存收容所變更", exact: true })
      .click();
    await expect(adminPage).toHaveURL(/ok=SHELTER_UPDATED/);

    // Disable shelter
    await adminPage.goto(shelterSearchUrl);
    const editedShelterCard = adminPage
      .locator("article")
      .filter({ hasText: testShelterName })
      .first();
    await expect(editedShelterCard).toContainText("E2E 已更新實體收容所簡介。");
    const disableForm = editedShelterCard.locator(
      'form:has(input[name="shelterId"])',
    );
    await disableForm.locator('input[name="reason"]').fill("E2E 停用測試原因");
    await disableForm.locator('input[name="confirm"]').check();
    await disableForm
      .getByRole("button", { name: "停用收容所", exact: true })
      .click();
    await expect(adminPage).toHaveURL(/ok=SHELTER_DISABLED/);

    // Restore shelter
    await adminPage.goto(shelterSearchUrl);
    const disabledShelterCard = adminPage
      .locator("article")
      .filter({ hasText: testShelterName })
      .first();
    await expect(disabledShelterCard).toContainText("已停用");
    const restoreForm = disabledShelterCard.locator(
      'form:has(input[name="shelterId"])',
    );
    await restoreForm.locator('input[name="reason"]').fill("E2E 復用測試原因");
    await restoreForm.locator('input[name="confirm"]').check();
    await restoreForm
      .getByRole("button", { name: "重新啟用收容所", exact: true })
      .click();
    await expect(adminPage).toHaveURL(/ok=SHELTER_RESTORED/);

    await adminPage.goto(shelterSearchUrl);
    await expect(
      adminPage
        .locator("article")
        .filter({ hasText: testShelterName })
        .first(),
    ).toContainText("啟用中");

    // AC4: Takedown pet-001, verify public 404 page, then restore
    await adminPage.goto("/admin/ops?tab=pets&q=pet-001");
    const petCard = adminPage
      .locator("article")
      .filter({ hasText: "ID: pet-001" })
      .first();
    await expect(petCard).toBeVisible();
    await petCard.locator('input[name="reason"]').fill("E2E 下架驗證測試");
    await petCard.locator('input[name="confirm"]').check();
    await petCard
      .getByRole("button", { name: "違規下架", exact: true })
      .click();
    await expect(adminPage).toHaveURL(/ok=PET_TAKEDOWN/);

    const guestCtx = await browser.newContext({ baseURL });
    const guestPage = await guestCtx.newPage();
    const hiddenRes = await guestPage.goto("/pets/pet-001");
    await expectNotFoundPage(guestPage, hiddenRes);

    // Restore pet-001
    await adminPage.goto("/admin/ops?tab=pets&q=pet-001");
    const takenDownCard = adminPage
      .locator("article")
      .filter({ hasText: "ID: pet-001" })
      .first();
    await takenDownCard.locator('input[name="reason"]').fill("E2E 復架驗證");
    await takenDownCard.locator('input[name="confirm"]').check();
    await takenDownCard
      .getByRole("button", { name: "復架此刊登", exact: true })
      .click();
    await expect(adminPage).toHaveURL(/ok=PET_RESTORED/);

    const visibleRes = await guestPage.goto("/pets/pet-001");
    expect(visibleRes?.status()).toBe(200);
    await expect(guestPage.locator("h1")).not.toHaveText("404");
    await guestCtx.close();
    await adminCtx.close();
  });

  test("AC6, AC7 & AC8: report flow, plain-text announcement publish/unpublish, and health page", async ({
    browser,
    baseURL,
  }) => {
    // AC6: Adopter submits report and duplicate is blocked
    const adopterCtx = await browser.newContext({ baseURL });
    const adopterPage = await adopterCtx.newPage();
    await login(adopterPage, "adopter@example.com");
    await expect(adopterPage).toHaveURL(/\/me/);

    await adopterPage.goto("/report?type=PET&targetId=pet-002");
    await expect(
      adopterPage.getByRole("heading", { name: "提交檢舉", exact: true }),
    ).toBeVisible();
    await adopterPage
      .locator('select[name="category"]')
      .selectOption("MISLEADING");
    await adopterPage
      .locator('textarea[name="reason"]')
      .fill("E2E 測試檢舉：確認刊登內容與重複檢舉防護。");
    await adopterPage
      .getByRole("button", { name: "送出檢舉", exact: true })
      .click();
    await expect(adopterPage).toHaveURL(/ok=REPORT_SUBMITTED/);
    await expect(adopterPage.locator('[role="status"]')).toContainText(
      "已收到你的檢舉",
    );

    await adopterPage
      .locator('select[name="category"]')
      .selectOption("MISLEADING");
    await adopterPage
      .locator('textarea[name="reason"]')
      .fill("E2E 重複檢舉應被阻擋。");
    await adopterPage
      .getByRole("button", { name: "送出檢舉", exact: true })
      .click();
    await expect(adopterPage).toHaveURL(/error=DUPLICATE_REPORT/);
    await adopterCtx.close();

    // Admin reviews report, publishes & unpublishes announcement, checks health
    const adminCtx = await browser.newContext({ baseURL });
    const adminPage = await adminCtx.newPage();
    await login(adminPage, "admin@example.com");
    await expect(adminPage).toHaveURL(/\/admin/);

    await adminPage.goto("/admin/ops?tab=reports&status=OPEN");
    const reportCard = adminPage
      .locator("article")
      .filter({ hasText: "E2E 測試檢舉" })
      .first();
    await expect(reportCard).toBeVisible();
    await reportCard
      .locator('select[name="decision"]')
      .selectOption("RESOLVED");
    await reportCard
      .locator('textarea[name="resolutionNote"]')
      .fill("E2E 審理完成並結案");
    await reportCard.locator('input[name="confirm"]').check();
    await reportCard
      .getByRole("button", { name: "送出審理結果", exact: true })
      .click();
    await expect(adminPage).toHaveURL(/ok=REPORT_RESOLVED/);

    // AC7: Publish plain-text announcement with HTML tags and verify no script execution
    await adminPage.goto("/admin/ops?tab=announcements");
    const publishCard = adminPage
      .locator("article")
      .filter({ hasText: "發布全站公告 / 維護通知" })
      .first();
    const xssPayload = "<script>window.__opsXss=1</script>系統例行維護";
    await publishCard.locator('input[name="titleZh"]').fill("E2E 維護通知");
    await publishCard.locator('input[name="titleEn"]').fill("E2E Maintenance");
    await publishCard
      .locator('select[name="severity"]')
      .selectOption("MAINTENANCE");
    await publishCard.locator('textarea[name="bodyZh"]').fill(xssPayload);
    await publishCard.locator('textarea[name="bodyEn"]').fill(xssPayload);
    await publishCard
      .getByRole("button", { name: "發布公告", exact: true })
      .click();
    await expect(adminPage).toHaveURL(/ok=ANNOUNCEMENT_PUBLISHED/);

    await adminPage.goto("/");
    const banner = adminPage.locator('section[aria-label="系統公告與維護通知"]');
    await expect(banner).toBeVisible();
    await expect(banner).toContainText("E2E 維護通知");
    await expect(banner).toContainText(xssPayload);
    const xssRan = await adminPage.evaluate(
      () => (window as unknown as { __opsXss?: number }).__opsXss,
    );
    expect(xssRan).toBeUndefined();

    // Unpublish announcement so site returns to clean state
    await adminPage.goto("/admin/ops?tab=announcements");
    const annCard = adminPage
      .locator("article")
      .filter({ hasText: "E2E 維護通知" })
      .first();
    await annCard.locator('input[name="reason"]').fill("E2E 測試結束撤下");
    await annCard.locator('input[name="confirm"]').check();
    await annCard
      .getByRole("button", { name: "撤下公告", exact: true })
      .click();
    await expect(adminPage).toHaveURL(/ok=ANNOUNCEMENT_UNPUBLISHED/);

    // AC8: Health page renders read-only diagnostics
    await adminPage.goto("/admin/ops?tab=health");
    await expect(adminPage.locator('[role="note"]')).toContainText(
      "即時唯讀健康探測",
    );
    await expect(adminPage.getByText("服務運行時間")).toBeVisible();
    await expect(adminPage.getByText("資料庫（唯讀查詢）")).toBeVisible();
    await expect(
      adminPage.getByText("連線正常", { exact: true }),
    ).toBeVisible();
    await expect(adminPage.getByText("附件儲存探測")).toBeVisible();
    await expect(
      adminPage.getByText("設定完成", { exact: true }),
    ).toBeVisible();
    await adminCtx.close();
  });
});
