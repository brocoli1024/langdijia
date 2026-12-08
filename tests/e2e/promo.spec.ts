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

test("browse and play a past short", async ({ page }) => {
  await page.goto("/promo");
  const links = page.locator(".film-library a");
  await expect(links).toHaveCount(30);
  await links.last().click();
  await expect(page.locator("video")).toHaveCount(1);
  await expect(page.locator("track")).toHaveCount(2);
});

test("adoption hub and policies fit phone and desktop", async ({ page }) => {
  for (const width of [390, 1280]) {
    await page.setViewportSize({ width, height: 850 });
    for (const path of ["/adopt", "/promo", "/privacy", "/terms"]) {
      await page.goto(path);
      expect(
        await page.evaluate(
          () => document.documentElement.scrollWidth <= innerWidth,
        ),
      ).toBe(true);
      if (path === "/adopt") {
        await expect(page.locator(".adoption-hub a")).toHaveCount(6);
        await expect
          .poll(() =>
            page
              .locator(".adopt-ways img")
              .evaluateAll((nodes) =>
                nodes.every((n) => (n as HTMLImageElement).naturalWidth > 0),
              ),
          )
          .toBe(true);
      }
      if (["/privacy", "/terms"].includes(path))
        await expect(page.locator("h1")).not.toContainText("草稿");
    }
  }
});
