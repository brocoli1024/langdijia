import { test, expect, type Page } from "@playwright/test";

import { applicationGroups } from "../../src/features/forms/fields";
async function signIn(page: Page, role: "adopter" | "staff") {
  await page.goto("/auth/login");
  await page.locator("[name=email]").fill(role + "@example.com");
  await page.locator("[name=password]").fill("Passw0rd!demo");
  await page.locator("form button").click();
  await page.waitForURL(role === "staff" ? "**/shelter" : "**/me");
}
test("questionnaire creates versioned results with five available companions", async ({
  page,
}) => {
  test.setTimeout(120000);
  await signIn(page, "adopter");
  await page.goto("/match");
  const origin = new URL(page.url()).origin;
  const incomplete = await page.request.post("/api/match", {
    headers: { Origin: origin },
    data: { hours: "0" },
  });
  expect(incomplete.status()).toBe(422);
  for (const [index, key] of [
    "hours",
    "play",
    "area",
    "experience",
    "allergy",
  ].entries()) {
    const button = page.getByRole("button", {
      name: index === 4 ? "查看配對" : "下一步",
      exact: true,
    });
    const field = page.locator('[name="' + key + '"]');
    await button.click();
    await expect(field).toBeFocused();
    await field.selectOption("0");
    await button.click();
  }
  await expect(page).toHaveURL(/\/match\/result\//);
  await expect(page.locator("article")).toHaveCount(5);
  await expect(page.getByRole("link", { name: "下載分享圖" })).toBeVisible();
});
test("applicant resumes a draft and supplies information before staff approval", async ({
  page,
  browser,
  baseURL,
}) => {
  test.setTimeout(180000);
  const staffContext = await browser.newContext({ baseURL });
  try {
    const staffPage = await staffContext.newPage();
    await signIn(page, "adopter");
    for (const id of ["pet-196", "pet-191", "pet-186", "pet-181", "pet-176"]) {
      await page.goto("/adopt/" + id + "/apply");
      if (await page.locator("[name=adult]").count()) break;
    }
    const name = (
      await page.getByRole("heading", { level: 1 }).innerText()
    ).replace("申請領養 ", "");
    for (let i = 0; i < applicationGroups.length; i++) {
      for (const f of applicationGroups[i].fields) {
        const control = page.locator('[name="' + f.key + '"]');
        if (f.values)
          await control.selectOption(f.values.length > 1 ? "1" : "0");
        else if (f.input === "checkbox") await control.check();
        else
          await control.fill(
            f.key === "email"
              ? "test@example.org"
              : f.key === "phone"
                ? "0912345678"
                : f.input === "number"
                  ? "4"
                  : f.key === "name" || f.key === "signature"
                    ? "Demo Applicant"
                    : "Demo care plan",
          );
      }
      if (i === 1) {
        await page
          .getByRole("button", { name: "儲存草稿", exact: true })
          .click();
        await expect(page.getByRole("status")).toHaveText("草稿已儲存");
        await page.reload();
        await expect(page.locator("[name=changes]")).toHaveValue(
          "Demo care plan",
        );
      }
      await page
        .getByRole("button", {
          name: i === 8 ? "送出申請" : "下一步",
          exact: true,
        })
        .click();
    }
    await expect(page).toHaveURL(/\/me\/applications/);
    await signIn(staffPage, "staff");
    await staffPage.goto("/shelter/applications");
    await staffPage.getByRole("link", { name, exact: true }).first().click();
    const advance = async (status: string, note?: string) => {
      const form = staffPage.locator("form").filter({
        has: staffPage.locator('input[name=to][value="' + status + '"]'),
      });
      if (note) await form.locator("textarea").fill(note);
      await form.locator("button").click();
      await expect(form).toHaveCount(0);
    };
    await advance("IN_REVIEW");
    await advance("NEED_INFO", "Please describe the resting space.");
    await page.reload();
    const card = page
      .locator("article")
      .filter({ has: page.getByRole("heading", { name, exact: true }) });
    await card
      .locator("[name=note]")
      .fill("A quiet space with bedding is ready.");
    await card.getByRole("button", { name: "送出補件" }).click();
    await expect(card.locator("[name=note]")).toHaveCount(0);
    await staffPage.reload();
    await advance("HOME_VISIT", "Video call completed.");
    await advance("APPROVED");
    await expect(
      staffPage.getByRole("heading", { name: name + " · 已核准" }),
    ).toBeVisible();
    await expect(
      staffPage.getByRole("button", { name: "確認完成交接" }),
    ).toBeVisible();
  } finally {
    await staffContext.close();
  }
});
