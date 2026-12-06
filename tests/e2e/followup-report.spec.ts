import { test, expect } from "@playwright/test";
test("staff can revisit filtered months and download empty reports", async ({
  page,
}) => {
  await page.goto("/auth/login");
  await page.locator("[name=email]").fill("staff@example.com");
  await page.locator("[name=password]").fill("Passw0rd!demo");
  await page.getByRole("button", { name: "登入", exact: true }).click();
  await expect(page).toHaveURL(/\/shelter$/);
  await page.goto("/shelter/followups?month=2099-01");
  for (const name of [
    "上個月",
    "下個月",
    "全部月份",
    "只看逾期",
    "只看需要協助",
  ])
    await page.getByRole("link", { name, exact: true }).click();
  await page.reload();
  await expect(page.locator("select[name=wellbeing]")).toHaveValue(
    "NEEDS_SUPPORT",
  );
  await page.goto("/shelter/followups?month=2099-01");
  await expect(page.getByText("沒有符合條件的回報")).toBeVisible();
  await expect(page.getByRole("link", { name: "下載 Excel" })).toHaveAttribute(
    "href",
    /month=2099-01/,
  );
});
test("adopters cannot download shelter reports", async ({ page }) => {
  await page.goto("/auth/login");
  await page.locator("[name=email]").fill("adopter@example.com");
  await page.locator("[name=password]").fill("Passw0rd!demo");
  await page.getByRole("button", { name: "登入", exact: true }).click();
  await expect(page).toHaveURL(/\/me$/);
  expect((await page.request.get("/shelter/followups/export")).status()).toBe(
    404,
  );
});
