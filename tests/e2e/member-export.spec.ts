import { test, expect } from "@playwright/test";
import { fillMemberBasic } from "./member-basic";
test("member export includes every registration field and readable choices", async ({
  page,
}) => {
  await page.goto("/auth/register");
  const email = "export-" + Date.now() + "@example.test";
  for (const [key, value] of Object.entries({
    name: "匯出測試",
    email,
    password: "Valid-test-729!",
  }))
    await page.locator("[name=" + key + "]").fill(value);
  await fillMemberBasic(page);
  await page.locator("[name=consent]").check();
  await page.getByRole("button", { name: "建立帳號" }).click();
  await expect(page).toHaveURL(/\/me$/);
  const r = await page.request.get("/me/privacy/export");
  expect(r.headers()["cache-control"]).toContain("no-store");
  const data = await r.json();
  expect(data).toMatchObject({
    email,
    name: "匯出測試",
    basic: {
      phone: "0000000000",
      city: "台北市",
      district: "測試區",
      people: "2",
      years: "1",
      pets: "無",
      age: "0",
      child: "0",
      elder: "0",
      homeType: "0",
    },
  });
  expect(data.basicDetails.child.value).toEqual(["否", "No"]);
  expect(Object.keys(data.basicDetails).sort()).toEqual(
    Object.keys(data.basic).sort(),
  );
  expect(data.passwordHash).toBeUndefined();
});
