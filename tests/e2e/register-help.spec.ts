import { test, expect } from "@playwright/test";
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
