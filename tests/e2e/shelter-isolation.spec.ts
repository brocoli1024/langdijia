import { test, expect, type Page } from "@playwright/test";

async function loginAndOpenShelter(page: Page, email: string) {
  await page.goto("/auth/login");
  await page.locator("[name=email]").fill(email);
  await page.locator("[name=password]").fill("Passw0rd!demo");
  await page.locator("form button").click();
  await page.waitForURL(
    (url) => url.pathname === "/me" || url.pathname === "/shelter",
  );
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

async function managedPetIds(page: Page): Promise<string[]> {
  const inputs = await page.locator('form.pm-task input[name="id"]').all();
  const ids: string[] = [];
  for (const input of inputs) {
    const value = await input.getAttribute("value");
    if (value) ids.push(value);
  }
  return ids;
}

test("shelter staff accounts see only their own editable pets across isolated contexts", async ({
  browser,
  baseURL,
}) => {
  const origin = baseURL ?? "http://127.0.0.1:3107";
  const ctx1 = await browser.newContext();
  const ctx2 = await browser.newContext();
  try {
    const page1 = await ctx1.newPage();
    const page2 = await ctx2.newPage();

    await loginAndOpenShelter(page1, "staff@example.com");
    await loginAndOpenShelter(page2, "e2e-staff-2@example.test");

    const staff1Ids = await managedPetIds(page1);
    const staff2Ids = await managedPetIds(page2);

    // Staff 1 manages shelter-1 (pet-001) and cannot see shelter-3 (pet-003).
    expect(staff1Ids).toContain("pet-001");
    expect(staff1Ids).not.toContain("pet-003");
    const staff1Row = page1.locator(
      'form.pm-task:has(input[name="id"][value="pet-001"])',
    );
    await expect(staff1Row).toBeVisible();
    await expect(staff1Row.locator('input[name="name"]')).toBeEditable();
    await expect(
      page1.locator('form.pm-task:has(input[name="id"][value="pet-003"])'),
    ).toHaveCount(0);
    await expect(
      page1.locator('select[name="activeShelter"] option[value="shelter-3"]'),
    ).toHaveCount(0);

    // Staff 2 manages shelter-3 (pet-003) and cannot see shelter-1 (pet-001).
    expect(staff2Ids).toContain("pet-003");
    expect(staff2Ids).not.toContain("pet-001");
    const staff2Row = page2.locator(
      'form.pm-task:has(input[name="id"][value="pet-003"])',
    );
    await expect(staff2Row).toBeVisible();
    await expect(staff2Row.locator('input[name="name"]')).toBeEditable();
    await expect(
      page2.locator('form.pm-task:has(input[name="id"][value="pet-001"])'),
    ).toHaveCount(0);
    await expect(
      page2.locator('select[name="activeShelter"] option[value="shelter-1"]'),
    ).toHaveCount(0);

    // Zero overlap between the two shelters' editable pet rows.
    expect(staff1Ids.filter((id) => staff2Ids.includes(id))).toEqual([]);

    // Tampering with the active_shelter cookie must not grant cross-shelter access.
    await ctx1.addCookies([
      { name: "active_shelter", value: "shelter-3", url: origin },
    ]);
    await page1.reload();
    await expect(
      page1.getByRole("heading", {
        level: 1,
        name: /收容所工作台|Shelter dashboard/,
      }),
    ).toBeVisible();
    const afterTamperIds = await managedPetIds(page1);
    expect(afterTamperIds).toContain("pet-001");
    expect(afterTamperIds).not.toContain("pet-003");

    // Mobile 390px: no horizontal overflow and dashboard entry/queue/followup links intact.
    await page1.setViewportSize({ width: 390, height: 844 });
    expect(
      await page1.evaluate(
        () => document.documentElement.scrollWidth <= window.innerWidth,
      ),
    ).toBe(true);
    await expect(
      page1.locator('a[href="/shelter/pets/new"]').first(),
    ).toBeVisible();
    await expect(
      page1.locator('a[href="/shelter/applications?status=TO_REVIEW"]'),
    ).toBeVisible();
    await expect(
      page1.locator(
        'a[href="/shelter/followups?month=all&status=pendingReview"]',
      ),
    ).toBeVisible();
    await page1.goto("/shelter/applications");
    expect(
      await page1.evaluate(
        () => document.documentElement.scrollWidth <= window.innerWidth,
      ),
    ).toBe(true);
    await page1.goto("/rehome");
    await expect(
      page1.locator('a[href="/shelter/pets/new"]').first(),
    ).toBeVisible();
    expect(
      await page1.evaluate(
        () => document.documentElement.scrollWidth <= window.innerWidth,
      ),
    ).toBe(true);
  } finally {
    await ctx1.close();
    await ctx2.close();
  }
});
