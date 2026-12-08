import { test, expect } from "@playwright/test";
test("language switching preserves animal identity, and the read-only donation archive", async ({
  page,
}) => {
  await page.setViewportSize({ width: 320, height: 850 });
  await page.goto("/pets/pet-073");
  await page.locator(".locale").click();
  await expect(page.locator("html")).toHaveAttribute("lang", "en");
  await expect(page.locator("main")).toContainText("Golden Retriever");
  await expect(
    page.getByRole("button", { name: "Share pet profile" }),
  ).toBeVisible();
  await page.locator(".locale").click();
  await expect(page.locator("main")).toContainText("黃金獵犬");
  await page.locator(".locale").click();
  await expect(page.locator("html")).toHaveAttribute("lang", "en");
  await page.goto("/donate");
  await expect(page.locator("main")).toContainText("Donations are closed");
  await expect(page.locator("main form")).toHaveCount(0);
});
