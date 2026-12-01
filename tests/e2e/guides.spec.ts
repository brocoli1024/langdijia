import { expect, test } from "@playwright/test";

test("read guide answers and return to the previous page", async ({ page }) => {
  test.setTimeout(180000);
  await page.goto("/guides");
  const questions = page.locator(".guide-qa details");
  await expect(questions).toHaveCount(5);
  await questions.first().locator("summary").focus();
  await page.keyboard.press("Enter");
  await expect(questions.first().locator("p")).toContainText("我想領養");
  await page.getByRole("link", { name: "返回上一頁" }).click();
  await expect(page).toHaveURL(/\/$/, { timeout: 60000 });
  await page.goto("/about");
  await page
    .getByRole("link", { name: "領養指南", exact: true })
    .first()
    .click();
  await page.getByRole("link", { name: "領養流程", exact: true }).click();
  await expect(page.locator(".guide-qa summary")).toHaveCount(1);
  await expect(page.getByRole("link", { name: /養寵小學堂/ })).toHaveAttribute(
    "href",
    "/play#care_quiz",
  );
  await page.getByRole("link", { name: "返回上一頁" }).click();
  await expect(page).toHaveURL(/\/guides$/);
  await page.getByRole("link", { name: "返回上一頁" }).click();
  await expect(page).toHaveURL(/\/about$/);
});
