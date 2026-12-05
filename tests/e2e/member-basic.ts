import type { Page } from "@playwright/test";
export async function fillMemberBasic(page: Page) {
  for (const [key, value] of Object.entries({
    phone: "0000000000",
    city: "台北市",
    district: "測試區",
    people: "2",
    years: "1",
    pets: "無",
  }))
    await page.locator("[name=" + key + "]").fill(value);
  for (const key of ["age", "child", "elder", "homeType"])
    await page.locator("[name=" + key + "]").selectOption("0");
}
