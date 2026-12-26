import { test, expect, type Page } from "@playwright/test";
import { fillMemberBasic } from "./member-basic";
test("duplicate registration offers bilingual sign-in and preserves destination", async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/auth/register?next=%2Fme");
  for (const [key, value] of Object.entries({
    name: "測試",
    email: "adopter@example.com",
    password: "Example-test-123!",
  }))
    await page.locator("[name=" + key + "]").fill(value);
  await fillMemberBasic(page);
  await page.locator("[name=consent]").check();
  await page.getByRole("button", { name: "建立帳號" }).click();
  const alert = page.locator("main [role=alert]");
  await expect(alert).toContainText("已註冊");
  await page.locator(".locale").click();
  await expect(alert).toContainText("already registered");
  await alert.getByRole("link").click();
  await expect(page).toHaveURL(/auth\/login\?next=%2Fme/i);
});

async function expectNoOverflow(page: Page) {
  const overflow = await page.evaluate(
    () => document.documentElement.scrollWidth - window.innerWidth,
  );
  expect(overflow).toBeLessThanOrEqual(0);
}

test("auth notices, register autocomplete, and /me member ID fit at 390px", async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });

  await page.goto("/auth/register");
  const registerNotice = page.locator("main h1 + aside");
  await expect(registerNotice).toContainText("浪抵家為動物領養示範站");
  await expect(registerNotice).toContainText("本站專用密碼");
  await expect(registerNotice).toContainText("虛構姓名");
  await expect(registerNotice).toContainText("範例信箱");
  await expect(registerNotice).toContainText("儲存");
  await expect(registerNotice.locator('a[href="/privacy"]')).toBeVisible();
  for (const name of [
    "name",
    "email",
    "age",
    "phone",
    "city",
    "district",
    "people",
    "child",
    "elder",
    "homeType",
    "years",
  ]) {
    await expect(page.locator(`[name="${name}"]`)).toHaveAttribute(
      "autocomplete",
      "off",
    );
  }
  await expect(page.locator('[name="password"]')).toHaveAttribute(
    "autocomplete",
    "new-password",
  );
  await expectNoOverflow(page);

  await page.locator(".locale").click();
  await expect(registerNotice).toContainText("animal adoption demo site");
  await expect(registerNotice.locator('a[href="/privacy"]')).toBeVisible();
  await expectNoOverflow(page);
  await page.locator(".locale").click();
  await expect(registerNotice).toContainText("浪抵家為動物領養示範站");

  await page.goto("/auth/reset");
  const resetNotice = page.locator("main h1 + aside");
  await expect(resetNotice).toContainText("浪抵家為動物領養示範站");
  await expect(resetNotice).toContainText("本站專用密碼");
  await expect(resetNotice).toContainText("復原碼");
  await expect(resetNotice.locator('a[href="/privacy"]')).toBeVisible();
  await expectNoOverflow(page);

  await page.goto("/auth/login");
  const loginNotice = page.locator("main h1 + aside");
  await expect(loginNotice).toContainText("浪抵家為動物領養示範站");
  await expect(loginNotice).toContainText("本站專用密碼");
  await expect(loginNotice).toContainText("共用示範帳戶");
  await expect(loginNotice.locator('a[href="/privacy"]')).toBeVisible();
  await expect(page.locator('[name="email"]')).toHaveAttribute(
    "autocomplete",
    "email",
  );
  await expect(page.locator('[name="password"]')).toHaveAttribute(
    "autocomplete",
    "current-password",
  );
  await expectNoOverflow(page);

  await page.locator('[name="email"]').fill("adopter@example.com");
  await page.locator('[name="password"]').fill("Passw0rd!demo");
  await page.getByRole("button", { name: "登入", exact: true }).click();
  await expect(page).toHaveURL(/\/me$/);

  const sessionRes = await page.request.get("/api/auth/session");
  const session = (await sessionRes.json()) as { user?: { id?: string } };
  const expectedId = session.user?.id;
  expect(expectedId).toBeTruthy();
  if (!expectedId) throw new Error("Missing authenticated user id");

  const memberDetails = page.locator("main header details");
  const memberCode = memberDetails.locator("code");
  await expect(memberDetails.locator("summary")).toContainText("會員 ID");
  await expect(memberCode).toBeHidden();
  await memberDetails.locator("summary").click();
  await expect(memberCode).toBeVisible();
  await expect(memberCode).toHaveText(expectedId);
  await expectNoOverflow(page);

  await page.locator(".locale").click();
  await expect(memberDetails.locator("summary")).toContainText("Member ID");
  await expect(memberCode).toHaveText(expectedId);
  await expectNoOverflow(page);
});
