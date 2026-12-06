import { test, expect, type Page } from "@playwright/test";
async function login(page: Page, email: string) {
  await page.goto("/auth/login");
  await page.locator("[name=email]").fill(email);
  await page.locator("[name=password]").fill("Passw0rd!demo");
  await page.getByRole("button", { name: "登入", exact: true }).click();
  await expect(page).toHaveURL(/\/(me|shelter)$/);
}
test("manual reminder survives reload and links to the same bilingual check-in", async ({
  page,
  browser,
  baseURL,
}) => {
  await login(page, "staff@example.com");
  await page.goto("/shelter/followups?month=all");
  const row = page
    .getByRole("row")
    .filter({ hasText: "相簿驗收毛孩" })
    .filter({ has: page.getByRole("button", { name: "提醒領養人" }) })
    .first();
  await row.getByRole("button", { name: "提醒領養人" }).click();
  await expect(page.getByText("已送出站內提醒。")).toBeVisible();
  await expect(page).toHaveURL(/month=all/);
  await page.reload();
  await expect(page.getByText(/下次可提醒/).first()).toBeVisible();
  const owner = await browser.newPage({ baseURL });
  try {
    await login(owner, "album-owner@example.test");
    const link = owner.locator('a[href^="/me/followups#report-"]').first();
    const href = await link.getAttribute("href");
    await owner.locator(".locale").click();
    await expect(link).toHaveAttribute("href", href!);
    await link.click();
    await expect(owner.locator(href!.slice(href!.indexOf("#")))).toBeVisible();
  } finally {
    await owner.close();
  }
});
