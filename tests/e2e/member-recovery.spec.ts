import { test, expect } from "@playwright/test";
import { fillMemberBasic } from "./member-basic";
import { randomUUID } from "node:crypto";
test("household validation, profile, one-time recovery and invalidation", async ({
  page,
}) => {
  test.setTimeout(120000);
  const email = randomUUID() + "@example.org",
    pw = "Test-password-123",
    next = "Changed-password-456";
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/auth/register");
  const field = (name: string) => page.locator('[name="' + name + '"]').last();
  await expect(field("district")).toBeDisabled();
  await field("name").fill("測試會員");
  await field("email").fill(email);
  await field("password").fill(pw);
  await fillMemberBasic(page);
  await expect(field("district")).toBeEnabled();
  await field("child").selectOption("1");
  await field("elder").selectOption("1");
  await expect(field("people")).toHaveAttribute("min", "3");
  await field("people").fill("3");
  await field("consent").check();
  await page.getByRole("button", { name: "建立帳號" }).click();
  await page.waitForURL("**/me");
  await page.goto("/me/profile");
  await field("city").selectOption("新北市");
  await expect(field("district")).toHaveValue("");
  await field("district").selectOption("板橋區");
  await page.locator('[name="petsHas"][value="yes"]').check();
  await field("petsCount").fill("2");
  await page.getByRole("checkbox", { name: "狗" }).check();
  await page.getByRole("checkbox", { name: "貓" }).check();
  await field("petsVaccine").selectOption("partial");
  await field("petsNeuter").selectOption("na");
  await page.getByRole("button", { name: "儲存基本資料" }).click();
  await expect(page.getByText("已儲存基本資料。")).toBeVisible();
  await page.reload();
  await expect(field("city")).toHaveValue("新北市");
  await expect(field("district")).toHaveValue("板橋區");
  await expect(page.locator('[name="petsHas"][value="yes"]')).toBeChecked();
  await expect(field("petsCount")).toHaveValue("2");
  await expect(page.getByRole("checkbox", { name: "狗" })).toBeChecked();
  await expect(page.getByRole("checkbox", { name: "貓" })).toBeChecked();
  await expect(field("petsVaccine")).toHaveValue("partial");
  await expect(field("petsNeuter")).toHaveValue("na");
  await field("password").fill(pw);
  await page.getByRole("button", { name: "產生新的備援碼" }).click();
  const out = page.locator("main code");
  await expect(out).toHaveText(/^[a-f0-9]{36}$/);
  const code = await out.innerText();
  async function reset() {
    await page.goto("/auth/reset");
    await field("email").fill(email);
    await field("code").fill(code);
    await field("password").fill(next);
    await field("confirm").fill(next);
    await page.getByRole("button", { name: "重設密碼並登出所有裝置" }).click();
  }
  await reset();
  await page.waitForURL("**/auth/login?reset=1");
  await page.goto("/me");
  await expect(page).toHaveURL(/auth\/login/);
  await reset();
  await page.waitForURL("**/auth/reset?state=invalid");
  await page.goto("/auth/login");
  await field("email").fill(email);
  await field("password").fill(next);
  await page.locator("main form button").click();
  await page.waitForURL("**/me");
  await page.goto("/me/privacy");
  await field("password").fill(next);
  await page.getByRole("button", { name: "永久刪除帳號" }).click();
  await page.waitForURL((url) => url.pathname === "/");
});
