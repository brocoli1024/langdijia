import { test, expect, type Page } from "@playwright/test";

import { applicationGroups } from "../../src/features/forms/fields";
async function signIn(page: Page, role: "adopter" | "staff") {
  const expectedPath = role === "staff" ? "/shelter" : "/me";
  for (let attempt = 0; attempt < 2; attempt++) {
    await page.goto("/auth/login");
    await page.locator("[name=email]").fill(role + "@example.com");
    await page.locator("[name=password]").fill("Passw0rd!demo");
    await page.locator("form button").click();
    try {
      await page.waitForURL(
        (url) =>
          url.pathname === expectedPath ||
          (role === "staff" && url.pathname === "/me"),
        { timeout: 15_000 },
      );
      break;
    } catch (err) {
      if (attempt === 1) throw err;
    }
  }
  if (new URL(page.url()).pathname !== expectedPath) {
    await page.goto(expectedPath);
  }
  await page.waitForLoadState("domcontentloaded");
  await expect(page).toHaveURL(new RegExp(`${expectedPath}(?:\\?|$)`));
  if (role === "staff") {
    await expect(
      page.getByRole("heading", {
        level: 1,
        name: /收容所工作台|Shelter dashboard/,
      }),
    ).toBeVisible();
  } else {
    await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
  }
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
    const petId = new URL(page.url()).pathname.split("/")[2];
    const name = (
      await page.getByRole("heading", { level: 1 }).innerText()
    ).replace("申請領養 ", "");
    for (let i = 0; i < applicationGroups.length; i++) {
      for (const f of applicationGroups[i].fields) {
        if (
          [
            "petsSpecies",
            "petsVaccine",
            "petsNeuter",
            "petsCohabitation",
          ].includes(f.key)
        ) {
          continue;
        }
        if (f.key === "pets") {
          continue;
        }
        const control = page.locator('[name="' + f.key + '"]');
        if (f.key === "petsCount") {
          await expect(page.locator('textarea[name="pets"]')).toHaveCount(0);
          await expect(
            page.locator('input[type="hidden"][name="pets"]'),
          ).toHaveCount(1);
          await control.selectOption("0");
          await expect(
            page.locator('input[type="hidden"][name="pets"]'),
          ).toHaveValue("無");
          continue;
        }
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
      if (i === 4) {
        const nextBtn = page.getByRole("button", {
          name: "下一步",
          exact: true,
        });
        await nextBtn.click();
        await expect(page.getByRole("status")).toContainText(
          "請先成功上傳至少一張住家照片",
        );
        await expect(page.getByText("步驟 5 / 9")).toBeVisible();
        await page
          .getByRole("button", { name: "儲存草稿", exact: true })
          .click();
        await expect(page.getByRole("status")).toHaveText("草稿已儲存");

        const kindSelect = page.getByLabel("附件種類");
        const picker = page.locator("input[type=file][multiple]");
        await kindSelect.selectOption("LANDLORD_CONSENT");
        await picker.setInputFiles("public/videos/stories/ball.webp");
        await expect(page.getByText("已上傳 1/6")).toBeVisible({
          timeout: 30000,
        });
        await nextBtn.click();
        await expect(page.getByRole("status")).toContainText(
          "請先成功上傳至少一張住家照片",
        );
        await expect(page.getByText("步驟 5 / 9")).toBeVisible();
        page.once("dialog", (dialog) => dialog.accept());
        await page.getByRole("button", { name: "刪除附件 1" }).click();
        await expect(page.getByText("已上傳 0/6")).toBeVisible();

        await kindSelect.selectOption("HOME_PHOTO");
        await picker.setInputFiles([
          "public/videos/stories/ball.webp",
          "public/videos/stories/home.webp",
        ]);
        await expect(page.getByText("已上傳 2/6")).toBeVisible({
          timeout: 30000,
        });
        const attachment = page
          .locator('a[href^="/api/adoption/attachments/"]')
          .first();
        const url = await attachment.getAttribute("href");
        const before = await (await page.request.get(url!)).body();
        await page
          .locator('input[id^="replace-"]')
          .first()
          .setInputFiles("public/videos/stories/yarn.webp");
        await expect(page.getByText("已更換附件。")).toBeVisible();
        expect((await page.request.get(url!)).status()).toBe(200);
        expect(
          (await (await page.request.get(url!)).body()).equals(before),
        ).toBe(false);
        page.once("dialog", (dialog) => dialog.accept());
        await page.getByRole("button", { name: "刪除附件 1" }).click();
        await expect(page.getByText("已上傳 1/6")).toBeVisible();
        expect((await page.request.get(url!)).status()).toBe(404);
        page.once("dialog", (dialog) => dialog.accept());
        await page.getByRole("button", { name: "刪除附件 1" }).click();
        await expect(page.getByText("已上傳 0/6")).toBeVisible();
        await nextBtn.click();
        await expect(page.getByRole("status")).toContainText(
          "請先成功上傳至少一張住家照片",
        );
        await expect(page.getByText("步驟 5 / 9")).toBeVisible();
        await picker.setInputFiles("public/videos/stories/home.webp");
        await expect(page.getByText("已上傳 1/6")).toBeVisible({
          timeout: 30000,
        });
      }
      if (i === 8) {
        const summary = page.locator("dl.flow-summary");
        await expect(summary).toContainText("現有寵物數量、種類、疫苗及絕育情形");
        await expect(summary).not.toContainText("現有寵物數量（0–99 隻）");
        await expect(summary).not.toContainText("現有寵物種類（可複選）");
        await expect(summary).not.toContainText("現有寵物疫苗施打狀態");
        await expect(summary).not.toContainText("現有寵物絕育狀態");
        await expect(summary).not.toContainText("現有寵物共處經驗");
        const signature = page.locator("[name=signature]");
        await signature.fill("Different name");
        await page.getByRole("button", { name: "送出申請" }).click();
        await expect(page.getByRole("status")).toContainText("電子簽名必須");
        await signature.fill("Demo Applicant");
      }
      if (i === 1) {
        const url = page.url();
        await page.route(url, (route) =>
          route.request().method() === "POST"
            ? route.fulfill({ status: 500, body: "test failure" })
            : route.continue(),
        );
        await page.locator("[name=changes]").fill("Demo care plan revised");
        await expect(page.getByText(/草稿尚未儲存/)).toBeVisible();
        await page.unroute(url);
        await page.locator("[name=changes]").fill("Demo care plan");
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
    const applicationLink = staffPage
      .getByRole("link", { name, exact: true })
      .first();
    const applicationPage = await applicationLink.getAttribute("href");
    await staffPage.goto(applicationPage!);
    await expect(
      staffPage
        .locator("dl.flow-summary")
        .filter({ hasText: "現有寵物數量、種類、疫苗及絕育情形" }),
    ).toContainText("無");
    await expect(staffPage.locator("main")).not.toContainText(
      "現有寵物數量（0–99 隻）",
    );
    await expect(staffPage.locator("main")).not.toContainText(
      "現有寵物種類（可複選）",
    );
    await expect(staffPage.locator("main")).not.toContainText(
      "現有寵物疫苗施打狀態",
    );
    await expect(staffPage.locator("main")).not.toContainText(
      "現有寵物絕育狀態",
    );
    await expect(staffPage.locator("main")).not.toContainText(
      "現有寵物共處經驗",
    );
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
    await staffPage.getByRole("button", { name: "確認完成交接" }).click();
    await expect(
      staffPage.getByRole("button", { name: "確認完成交接" }),
    ).toHaveCount(0);
    await page.goto("/me/adopted/" + petId);
    await expect(
      page.getByRole("heading", { name: "到家第 1 天" }),
    ).toBeVisible();
    const firstTask = page.locator(".journey-check input").first();
    await firstTask.click();
    await expect(firstTask).toBeChecked();
    await expect(page.getByText(/已完成 1 \/ .*項照護待辦/)).toBeVisible();
    await page.reload();
    await expect(firstTask).toBeChecked();
    const ask = page.locator("#journey-ask");
    await ask.locator("[name=question]").fill("人用藥怎麼避免被毛孩翻到？");
    await ask.getByRole("button", { name: "查詢答案" }).click();
    await expect(
      ask.getByRole("link", { name: "閱讀答案來源文章" }).first(),
    ).toBeVisible();
    await ask.locator("[name=question]").fill("我的狗吃了巧克力");
    await expect(ask.getByRole("alert")).toContainText("請盡快聯絡獸醫");
    await ask.locator("[name=question]").fill("股票投資怎麼做");
    await ask.getByRole("button", { name: "查詢答案" }).click();
    await expect(
      ask.getByRole("button", { name: "向收容所求助" }),
    ).toBeVisible();
  } finally {
    await staffContext.close();
  }
});

test("withdrawal keeps the old record and creates an independent draft", async ({
  page,
}) => {
  await signIn(page, "adopter");
  const path = "/adopt/pet-047/apply";
  await page.goto(path);
  await page.locator("[name=adult]").selectOption("1");
  await expect(page.getByText("最新變更已儲存。")).toBeVisible();
  await page.goto("/me/applications");
  const card = page
    .locator("article")
    .filter({ has: page.locator('a[href="' + path + '"]') })
    .first();
  await card.locator("summary").click();
  await card.getByText("確認撤回").click();
  await page.getByRole("link", { name: "重新申請" }).first().click();
  await expect(page.getByText(/這是新的申請/)).toBeVisible();
  await page.locator("[name=adult]").selectOption("1");
  await expect(page.getByText("最新變更已儲存。")).toBeVisible();
  await page.goto("/me/applications");
  await expect(page.locator('a[href="' + path + '"]')).toHaveText("繼續填寫");
  await expect(page.getByText(/已撤回/).first()).toBeVisible();
});
