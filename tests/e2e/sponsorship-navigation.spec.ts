import { expect, test } from "@playwright/test";
test("supply sponsorship replaces primary donation links while retaining legacy records", async ({
  page,
}) => {
  await page.goto("/");
  const nav = page.locator('.top-nav a[href="/sponsorship"]');
  await expect(nav).toHaveText("企業認購");
  await expect(page.locator('.features a[href="/sponsorship"]')).toContainText(
    "企業認購",
  );
  await page.locator(".locale").click();
  await expect(nav).toHaveText("Sponsor");
  await page.setViewportSize({ width: 320, height: 850 });
  await expect(
    page.locator('.bottom-nav a[href="/sponsorship"]'),
  ).toBeVisible();
  await page.goto("/pets/pet-073");
  await expect(
    page.locator('main a[href^="/sponsorship?shelterId="]'),
  ).toBeVisible();
  await page.goto("/donate");
  await expect(page.locator('main a[href="/sponsorship"]')).toBeVisible();
  await expect(page.locator("select[name=target]")).toHaveCount(0);
});
