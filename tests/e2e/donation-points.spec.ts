import { fillMemberBasic } from "./member-basic";
import { test, expect } from "@playwright/test";
test("mock pet donation produces a printable receipt and updates its allocated funds", async ({
  page,
}) => {
  await page.goto("/donate");
  const target = page.locator("select[name=target]");
  const pet = await target
    .locator('option[value^="PET:"]')
    .first()
    .getAttribute("value");
  const path = "/pets/" + pet!.slice(4);
  const detail = await page.context().newPage();
  await detail.goto(path);
  const initial = Number(
    await detail.locator("progress").getAttribute("value"),
  );
  await detail.close();
  await target.selectOption(pet!);
  await page.locator("[name=amount]").fill("375");
  await page.locator("button[type=submit], form button").first().click();
  await expect(page).toHaveURL(/donate\/pay/);
  await page.locator("button[value=PAID]").click();
  await expect(page.getByText("示範收據，無效")).toBeVisible();
  await expect(page.getByRole("heading", { name: "NT$ 375" })).toBeVisible();
  await expect(page.getByText(/PM-[a-f0-9]/)).toBeVisible();
  await page.goto(path);
  await expect(page.locator("progress")).toHaveAttribute(
    "value",
    String(initial + 375),
  );
});
test("registered adopter earns check-in points exactly once", async ({
  page,
}) => {
  await page.goto("/auth/register");
  await page.locator("[name=name]").fill("飯碗測試");
  await page
    .locator("[name=email]")
    .fill("points-" + Date.now() + "@example.test");
  await page.locator("[name=password]").fill("Valid-test-729!");
  await fillMemberBasic(page);
  await page.locator("[name=consent]").check();
  await page.getByRole("button", { name: "建立帳號" }).click();
  await expect(page).toHaveURL(/\/me$/);
  await page.goto("/play");
  const button = page
    .locator("form")
    .filter({ has: page.locator('input[value="daily_checkin"]') })
    .getByRole("button");
  await button.click();
  await expect(page.getByRole("status")).toContainText("已將積分");
  await button.click();
  await expect(page.getByRole("status")).toContainText("已領取");
  const pet = await page.locator("select[name=petId]").inputValue();
  await page.getByRole("link", { name: /餐食接飯/ }).click();
  await page.getByRole("button", { name: "開始遊戲" }).click();
  const lanes = page.locator(".pm-lanes button");
  async function expectCentered(index: number) {
    await expect
      .poll(async () => {
        const bowl = await page.locator(".pm-catcher").boundingBox();
        const lane = await lanes.nth(index).boundingBox();
        return bowl && lane
          ? Math.abs(bowl.x + bowl.width / 2 - lane.x - lane.width / 2)
          : Infinity;
      })
      .toBeLessThan(1);
  }
  await expectCentered(1);
  await expect(page.locator(".pm-drop [role=img]")).toHaveText(/🦴|🍇|🧅|🍫/u);
  await lanes.nth(2).click();
  await expectCentered(2);
  await page.keyboard.press("ArrowLeft");
  await page.keyboard.press("ArrowLeft");
  await expectCentered(0);
  await page.getByRole("button", { name: "退出遊戲" }).click();
  await expect(page).toHaveURL(new RegExp("/play\\?petId=" + pet));
  await page.getByRole("link", { name: /餐食接飯/ }).click();
  await page.getByRole("button", { name: "開始遊戲" }).click();
  const result = page.getByRole("status");
  await expect(result).toHaveText(/本局獲得 [1-9][0-9]* 虛擬點數/, {
    timeout: 75000,
  });
  const reward = Number((await result.innerText()).match(/[0-9]+/)![0]);
  await page.goto("/pets/" + pet);
  await expect(
    page.locator("section").filter({ has: page.locator(".meal-bowl") }),
  ).toContainText(String(10 + reward));
});
