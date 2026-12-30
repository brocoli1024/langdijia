import { test, expect, type Page } from "@playwright/test";

const STAFF_1 = "staff@example.com";
const STAFF_2 = "e2e-staff-2@example.test";
const DEMO_PASSWORD = "Passw0rd!demo";

async function loginAs(page: Page, email: string) {
  await page.goto("/auth/login");
  await page.locator("[name=email]").fill(email);
  await page.locator("[name=password]").fill(DEMO_PASSWORD);
  await page.locator("form button").click();
  await page.waitForURL(
    (url) => url.pathname === "/me" || url.pathname === "/shelter",
  );
}

async function openShelter(page: Page) {
  if (new URL(page.url()).pathname !== "/shelter") {
    await page.goto("/shelter");
  }
  await expect(
    page.getByRole("heading", {
      level: 1,
      name: /收容所工作台|Shelter dashboard/,
    }),
  ).toBeVisible();
}

test("stale tab after account switch shows permission alerts without 500 or mutation", async ({
  browser,
}) => {
  const ctx = await browser.newContext();
  try {
    const stalePetTab = await ctx.newPage();
    const staleListTab = await ctx.newPage();
    const staleDetailTab = await ctx.newPage();
    const switchTab = await ctx.newPage();

    // 1. Staff A opens pet dashboard, applications list, and application detail.
    await loginAs(stalePetTab, STAFF_1);
    await openShelter(stalePetTab);
    const petForm = stalePetTab.locator(
      'form.pm-task:has(input[name="id"][value="pet-001"])',
    );
    await expect(petForm).toBeVisible();
    const originalName = await petForm.locator('input[name="name"]').inputValue();

    await staleListTab.goto("/shelter/applications");
    const listForm = staleListTab.locator(
      'form:has(input[name="id"][value="e2e-review038-app-list"])',
    );
    await expect(listForm).toBeVisible();

    await staleDetailTab.goto("/shelter/applications/e2e-review038-app-detail");
    const detailForm = staleDetailTab.locator(
      'form:has(input[name="id"][value="e2e-review038-app-detail"]):has(input[name="to"][value="IN_REVIEW"])',
    );
    await expect(detailForm).toBeVisible();

    // 2. Same context logs in as Staff B in another tab.
    await loginAs(switchTab, STAFF_2);

    // 3. Returning to stale pet tab and clicking Save redirects safely with alert banner.
    await stalePetTab.bringToFront();
    await petForm.locator('input[name="name"]').fill("ShouldNotSave");
    await petForm.locator('button[type="submit"]').click();
    await expect(stalePetTab).toHaveURL(/\/shelter\?notice=pet-forbidden/);
    await expect(stalePetTab.locator('main p[role="alert"]')).toContainText(
      /您沒有權限修改此毛孩。|You do not have permission to edit this pet\./,
    );

    // 4. Returning to stale applications list tab and clicking Start review redirects with alert banner.
    await staleListTab.bringToFront();
    await listForm.locator('button[type="submit"]').click();
    await expect(staleListTab).toHaveURL(
      /\/shelter\/applications\?notice=application-forbidden/,
    );
    await expect(staleListTab.locator('main p[role="alert"]')).toContainText(
      /您沒有權限審核此申請。|You do not have permission to review this application\./,
    );

    // 5. Returning to stale application detail tab and submitting transition redirects with alert banner.
    await staleDetailTab.bringToFront();
    await staleDetailTab
      .locator(
        'form:has(input[name="id"][value="e2e-review038-app-detail"]):has(input[name="to"][value="IN_REVIEW"]) button[type="submit"]',
      )
      .click();
    await expect(staleDetailTab).toHaveURL(
      /\/shelter\/applications\?notice=application-forbidden/,
    );
    await expect(staleDetailTab.locator('main p[role="alert"]')).toContainText(
      /您沒有權限審核此申請。|You do not have permission to review this application\./,
    );

    // 6. Log back in as Staff A and verify pet name and both applications stayed unchanged.
    await loginAs(switchTab, STAFF_1);
    await openShelter(switchTab);
    const verifyPetForm = switchTab.locator(
      'form.pm-task:has(input[name="id"][value="pet-001"])',
    );
    await expect(verifyPetForm.locator('input[name="name"]')).toHaveValue(
      originalName,
    );
    await switchTab.goto("/shelter/applications/e2e-review038-app-list");
    await expect(
      switchTab.getByRole("heading", { level: 1 }),
    ).toContainText(/已送件|Submitted/);
    await switchTab.goto("/shelter/applications/e2e-review038-app-detail");
    await expect(
      switchTab.getByRole("heading", { level: 1 }),
    ).toContainText(/已送件|Submitted/);
  } finally {
    await ctx.close();
  }
});

test("authorized staff can start review once and duplicate stale submit shows status notice", async ({
  browser,
}) => {
  const ctx = await browser.newContext();
  try {
    const tab1 = await ctx.newPage();
    const tab2 = await ctx.newPage();

    await loginAs(tab1, STAFF_1);
    await tab1.goto("/shelter/applications/e2e-review038-app-dup");
    await tab2.goto("/shelter/applications/e2e-review038-app-dup");

    const form1 = tab1.locator(
      'form:has(input[name="id"][value="e2e-review038-app-dup"]):has(input[name="to"][value="IN_REVIEW"])',
    );
    const form2 = tab2.locator(
      'form:has(input[name="id"][value="e2e-review038-app-dup"]):has(input[name="to"][value="IN_REVIEW"])',
    );
    await expect(form1).toBeVisible();
    await expect(form2).toBeVisible();

    // Positive transition from tab 1.
    await form1.locator('button[type="submit"]').click();
    await expect(tab1.getByRole("heading", { level: 1 })).toContainText(
      /審核中|In review/,
    );

    // Duplicate/stale submit from tab 2 shows status notice instead of 500 or forbidden alert.
    await tab2.bringToFront();
    await form2.locator('button[type="submit"]').click();
    await expect(tab2).toHaveURL(
      /\/shelter\/applications\/e2e-review038-app-dup\?notice=application-stale/,
    );
    await expect(tab2.locator('main p[role="status"]')).toContainText(
      /此申請狀態已更新或已處理，請檢視最新內容。|This application was already updated or processed\. Please review the latest status\./,
    );
    await expect(tab2.getByRole("heading", { level: 1 })).toContainText(
      /審核中|In review/,
    );
  } finally {
    await ctx.close();
  }
});
