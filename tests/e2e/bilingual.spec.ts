import { test, expect } from "@playwright/test";
test("language switching preserves animal identity, bilingual search and donation values", async ({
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
  for (const query of ["Golden Retriever", "黃金獵犬", "Xiao Li Wan"]) {
    await page.locator('input[type="search"]').fill(query);
    await expect(
      page.locator('[name=target] option[value="PET:pet-073"]'),
    ).toHaveText(/Golden Retriever/);
  }
  const purpose = page.locator("[name=purpose]");
  await purpose.selectOption({ label: "Veterinary care" });
  await expect(purpose).toHaveValue("醫療");
});
