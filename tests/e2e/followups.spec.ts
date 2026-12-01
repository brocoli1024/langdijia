import { test, expect, type Page } from "@playwright/test";

async function signIn(page: Page, role: "adopter" | "staff") {
  await page.goto("/auth/login");
  await page.locator("[name=email]").fill(role + "@example.com");
  await page.locator("[name=password]").fill("Passw0rd!demo");
  await page.getByRole("button", { name: "登入", exact: true }).click();
  await expect(page).toHaveURL(role === "adopter" ? /\/me$/ : /\/shelter$/);
}

test("owner requests support and sees the shelter acknowledgement on the submitted check-in", async ({
  page,
  browser,
  baseURL,
}) => {
  const note = "到家後活動變少，想和照護人員討論適應安排。";
  await signIn(page, "adopter");
  await page.locator('a[href="/me/followups"]').click();
  const available = page
    .locator("form")
    .filter({ has: page.locator("select[name=wellbeing]") })
    .first();
  await available
    .locator("select[name=wellbeing]")
    .selectOption("NEEDS_SUPPORT");
  await available.locator("textarea[name=note]").fill(note);
  await available
    .getByRole("button", { name: "送出近況", exact: true })
    .click();
  const history = page.getByRole("article").filter({ hasText: note });
  await expect(history).toContainText("需要協助，希望收容所聯繫");
  await expect(history).toContainText("待收容所閱覽");
  await expect(
    page.getByText("尚未開放", { exact: true }).first(),
  ).toBeVisible();

  const staffContext = await browser.newContext({ baseURL });
  try {
    const staff = await staffContext.newPage();
    await signIn(staff, "staff");
    const dashboardLink = staff.getByRole("link", { name: "領養後回報管理" });
    await staff.goto((await dashboardLink.getAttribute("href"))!);
    await expect(staff).toHaveURL(/\/shelter\/followups$/, { timeout: 60000 });
    const report = staff.getByRole("article").filter({ hasText: note });
    await expect(
      report.getByRole("link", { name: "查看領養申請" }),
    ).toHaveAttribute(
      "href",
      "/shelter/applications/demo-followup-application",
    );
    await expect(report).toContainText("需要協助，希望收容所聯繫");
    await report.getByRole("button", { name: "確認已閱", exact: true }).click();
    await expect(report).toContainText("收容所已閱");
    await expect(
      report.getByRole("button", { name: "確認已閱", exact: true }),
    ).toHaveCount(0);
    const help = staff
      .locator("#journey-help .help-item")
      .filter({ hasText: note });
    await help.locator("textarea").fill("我們可以一起討論日常安排。");
    await help.locator("[name=close]").check();
    await help.getByRole("button", { name: "儲存回覆" }).click();
    await expect(help).toContainText("已結案");
    await page.reload();
    await expect(history).toContainText("收容所已閱");
    await page.locator("#journey-list a").first().click();
    await expect(page.locator("#journey-help")).toContainText(
      "我們可以一起討論日常安排。",
    );
  } finally {
    await staffContext.close();
  }
});
