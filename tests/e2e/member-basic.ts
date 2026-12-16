import type { Page } from "@playwright/test";
export async function fillMemberBasic(page: Page) {
  for (const [key, value] of Object.entries({
    phone: "0000000000",
    people: "2",
    years: "1",
  }))
    await page.locator("[name=" + key + "]").fill(value);
  for (const key of ["age", "child", "elder", "homeType"])
    await page.locator("[name=" + key + "]").selectOption("0");
  await page.locator('[name="city"]').selectOption("台北市");
  await page.locator('[name="district"]').selectOption("大安區");
  await page.locator('[name="petsHas"][value="no"]').check();
}
