import { expect, test } from "@playwright/test";

test("urgent wording and explicit recipients survive navigation and filtering", async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/aftercare/ask");
  for (const question of [
    "狗吃了布洛芬",
    "貓咪呼吸很困難",
    "我的狗吃了巧克力",
  ]) {
    await page.locator("[name=question]").fill(question);
    await expect(page.locator(".care-urgent")).toContainText("請盡快聯絡獸醫");
  }
  await page.goto("/auth/login");
  await page.locator("[name=email]").fill("adopter@example.com");
  await page.locator("[name=password]").fill("Passw0rd!demo");
  await page.locator("form button").click();
  await page.waitForURL("**/me");
  await page.goto("/pets/pet-216");
  await page.locator('a[href="/play?petId=pet-216"]').click();
  const chooser = page.locator("select[name=petId]");
  await expect(chooser).toHaveValue("");
  await expect(page.locator('a[href*="/games/"]')).toHaveCount(0);
  await expect(page.locator("input[name=key]")).toHaveCount(0);
  const [chosen] = await chooser.selectOption({ index: 1 });
  await page
    .locator("form")
    .filter({ has: chooser })
    .getByRole("button")
    .click();
  await expect(page.locator('a[href*="/games/catch"]')).toHaveAttribute(
    "href",
    "/play/games/catch?petId=" + chosen,
  );

  await page.goto("/donate?petId=pet-216");
  await expect(page.locator("main form")).toHaveCount(0);
  await expect(page.locator('main a[href="/sponsorship"]')).toBeVisible();
});
