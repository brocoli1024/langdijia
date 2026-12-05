import { fillMemberBasic } from "./member-basic";
import { test, expect } from "@playwright/test";

for (const width of [390, 1280])
  test("navigation and task feedback " + width, async ({ page }) => {
    test.setTimeout(65000);
    await page.setViewportSize({ width, height: 844 });
    await page.goto("/play?petId=pet-002");
    await expect(page).toHaveURL(/auth\/login/);
    await page.locator('a[href^="/auth/register"]').click();
    await page.locator("[name=name]").fill("測試");
    await page
      .locator("[name=email]")
      .fill("ux" + crypto.randomUUID() + "@example.com");
    await page.locator("[name=password]").fill("Demo1234!abc");
    await fillMemberBasic(page);
    await page.locator("[name=consent]").check();
    await page.locator("form button").click();
    await expect(page).toHaveURL(/play\?petId=pet-002/);
    await expect(page).toHaveTitle(/飼料任務/);
    await expect(page.getByRole("main")).toHaveCount(1);
    const answer = page.locator("select[name=answer]").first();
    await expect(answer).toHaveValue("");
    await answer.selectOption("0");
    await page.getByRole("button", { name: "送出答案" }).first().click();
    await expect(page.locator("#care_quiz .task-feedback")).toContainText(
      "解析",
    );
    await page.reload();
    await expect(page.locator("#care_quiz .task-feedback")).toContainText(
      "正解",
    );
    await page.goto("/play/games/memory-3?petId=pet-002");
    await page.getByRole("button", { name: "開始遊戲" }).click();
    await expect(page.getByText(/已配對組數/)).toContainText("0 / 3");
    await page.locator(".pm-memory button").first().click();
    await page.getByRole("button", { name: "退出遊戲" }).click();
    await expect(page).toHaveURL(/play\?petId=pet-002/);
    await page.locator(".more-nav summary").click();
    await page.locator('.more-nav a[href="/guides"]').click();
    await expect(page).toHaveTitle(/領養指南/);
    await expect(page.locator(".more-nav[open]")).toHaveCount(0);
    await page.goto("/guides/first-steps");
    await page.locator(".task-feedback").scrollIntoViewIfNeeded();
    expect(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth,
      ),
    ).toBeTruthy();
    if (width === 390) {
      const claim = page.getByText("已完成，可領取積分");
      await expect(claim).toBeVisible({ timeout: 28000 });
      await claim.click();
      await expect(page.locator("#read_guide select")).toHaveValue(
        "first-steps",
      );
    }
  });
