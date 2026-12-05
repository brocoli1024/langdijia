import { fillMemberBasic } from "./member-basic";
import { test, expect } from "@playwright/test";
test("guest swipes, saves a favorite and carries both into registration", async ({
  page,
}) => {
  await page.goto("/discover");
  await expect(
    page.getByRole("button", { name: "喜歡", exact: true }),
  ).toBeVisible();
  const pet = await page.locator(".deck-info h2").innerText();
  await page.getByRole("button", { name: "喜歡", exact: true }).click();
  await expect(page.locator(".deck-last")).toBeVisible();
  await page.goto("/me/likes");
  await expect(page.getByRole("heading", { name: pet })).toBeVisible();
  const favorite = page.locator(".fav-list button");
  await expect(favorite).toHaveAttribute("aria-pressed", "false");
  await favorite.click();
  await expect(favorite).toHaveAttribute("aria-pressed", "true");
  await page.goto("/auth/register");
  await page.locator("[name=name]").fill("滑卡測試");
  await page
    .locator("[name=email]")
    .fill("discovery-" + Date.now() + "@example.test");
  await page.locator("[name=password]").fill("Valid-test-729!");
  await fillMemberBasic(page);
  await page.locator("[name=consent]").check();
  await page.getByRole("button", { name: "建立帳號" }).click();
  await expect(page).toHaveURL(/\/me$/);
  await page.goto("/me/likes");
  await expect(page.getByRole("heading", { name: pet })).toBeVisible();
  await page.goto("/me/preferences");
  await expect(page.getByText(/已記錄滑卡/)).toContainText("1");
  await page.goto("/me/favorites");
  await expect(
    page.getByRole("heading", { name: pet, exact: true }),
  ).toBeVisible();
});
