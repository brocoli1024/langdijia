import { test, expect } from "@playwright/test";
test("two distinct playable stories with captions and readable transcripts", async ({
  page,
}) => {
  await page.goto("/promo");
  const videos = page.locator("video");
  await expect(videos).toHaveCount(2);
  expect(await videos.first().getAttribute("src")).not.toBe(
    await videos.last().getAttribute("src"),
  );
  for (const v of await videos.all()) {
    await expect(v.locator("track")).toHaveCount(2);
    await v.evaluate((el: HTMLVideoElement) => el.load());
    await expect
      .poll(() => v.evaluate((el: HTMLVideoElement) => el.readyState))
      .toBeGreaterThanOrEqual(2);
  }
  await page.locator("summary").filter({ hasText: "閱讀故事" }).first().click();
  await expect(page.locator("article details[open] p")).toHaveCount(3);
});
test("filter is public and independent of matching", async ({ page }) => {
  await page.goto("/filter");
  await page.locator("[name=species]").selectOption("CAT");
  await page.getByRole("button", { name: "查看結果" }).click();
  await expect(page.locator("[name=species]")).toHaveValue("CAT");
  await expect(page.locator(".pet-results a").first()).toBeVisible();
  await expect(page.locator('.pet-search a[href="/match"]')).toBeVisible();
});
