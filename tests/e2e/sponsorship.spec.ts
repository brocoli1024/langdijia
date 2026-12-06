import { test, expect, type Page } from "@playwright/test";
async function login(page: Page, role: string) {
  await page.goto("/auth/login");
  await page.locator("[name=email]").fill(role + "@example.com");
  await page.locator("[name=password]").fill("Passw0rd!demo");
  await page.getByRole("button", { name: "登入", exact: true }).click();
  await expect(page).not.toHaveURL(/auth\/login/);
}
test("private pledge through shipment and receipt", async ({
  page,
  browser,
}) => {
  await login(page, "adopter");
  await page.goto("/sponsorship?shelterId=shelter-1");
  await page.setViewportSize({ width: 320, height: 850 });
  await page.locator("[name=category]").selectOption("OTHER");
  await page.getByRole("button", { name: "篩選" }).press("Enter");
  await expect(page.getByText("沒有符合條件的需求")).toBeVisible();
  await page.goto("/sponsorship/demo-supply-shelter-1");
  const company = "Private-" + Date.now();
  await page.locator("[name=company]").fill(company);
  await page.locator("[name=contact]").fill(company + "@example.org");
  await page.locator("[name=quantity]").fill("1");
  await expect(page.locator("[name=publicName]")).not.toBeChecked();
  await page.locator("[name=confirmed]").check();
  await page.getByRole("button", { name: "確認認購" }).click();
  await page
    .locator("article")
    .filter({ hasText: company })
    .getByRole("button", { name: "標記已寄出" })
    .click();
  await expect(
    page.locator("article").filter({ hasText: company }),
  ).toContainText("已寄出");
  const staff = await browser.newPage({ baseURL: new URL(page.url()).origin });
  try {
    await staff.goto(
      new URL("/sponsorship/demo-supply-shelter-1", page.url()).href,
    );
    expect(await staff.content()).not.toContain(company);
    await login(staff, "staff");
    await staff.goto("/shelter/supplies");
    const row = staff
      .locator("section")
      .filter({ has: staff.locator("h3").filter({ hasText: company }) })
      .last();
    await row.getByRole("button", { name: "確認整筆收貨" }).click();
    await expect(row).toContainText("已收貨");
  } finally {
    await staff.close();
  }
});
