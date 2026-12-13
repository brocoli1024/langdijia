import { test, expect } from "@playwright/test";
test("filter, detail and swipe deck show real portraits; headings load local fonts", async ({
  page,
}) => {
  for (const width of [390, 1280]) {
    await page.setViewportSize({ width, height: 860 });
    for (const url of ["/", "/filter", "/discover"]) {
      await page.goto(url);
      await page.evaluate(() => document.fonts.ready.then(() => true));
      expect(
        await page.evaluate(
          () => document.documentElement.scrollWidth <= innerWidth,
        ),
      ).toBe(true);
      if (url === "/")
        expect(
          await page.evaluate(() =>
            document.fonts.check("700 40px JourneyMing", "下一個家"),
          ),
        ).toBe(true);
      if (url === "/filter") {
        const link = page.locator(".pet-results a").first(),
          photo = await link.locator("img").getAttribute("src");
        expect(photo).toMatch(/^\/pets\/portraits\/pet-\d+.webp$/);
        await link.click();
        await expect(
          page.locator(".pet-detail figure img").first(),
        ).toHaveAttribute("src", photo!);
      }
      if (url === "/discover") {
        const img = page.locator(".deck-portrait img").first();
        await expect(img).toHaveAttribute("src", /portraits/);
        await expect
          .poll(() => img.evaluate((n: HTMLImageElement) => n.naturalWidth))
          .toBeGreaterThan(0);
      }
    }
  }
});
