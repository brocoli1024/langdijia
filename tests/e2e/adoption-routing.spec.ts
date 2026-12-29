import { test, expect, type Page } from "@playwright/test";
import sharp from "sharp";
import { fillMemberBasic } from "./member-basic";
import { applicationGroups } from "../../src/features/forms/fields";
async function login(page: Page, user: "adopter" | "staff" | "admin") {
  const expectedPath =
    user === "staff" ? "/shelter" : user === "admin" ? "/admin" : "/me";
  for (let attempt = 0; attempt < 2; attempt++) {
    await page.goto("/auth/login");
    await page.locator("[name=email]").fill(user + "@example.com");
    await page.locator("[name=password]").fill("Passw0rd!demo");
    await page.getByRole("button", { name: "登入", exact: true }).click();
    try {
      await page.waitForURL(
        (url) =>
          url.pathname === expectedPath ||
          (user !== "adopter" && url.pathname === "/me"),
        { timeout: 15_000 },
      );
      break;
    } catch (err) {
      if (attempt === 1) throw err;
    }
  }
  if (new URL(page.url()).pathname !== expectedPath) {
    try {
      await page.goto(expectedPath);
    } catch (err) {
      if (
        !(err instanceof Error) ||
        !err.message.includes("net::ERR_ABORTED")
      ) {
        throw err;
      }
      await page.goto(expectedPath);
    }
  }
  await page.waitForLoadState("domcontentloaded");
  await expect(page).toHaveURL(new RegExp(`${expectedPath}(?:\\?|$)`));
  if (user === "staff") {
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
test("two different shelters and PNG reproduction", async ({
  page,
  browser,
  baseURL,
}) => {
  test.setTimeout(320000);
  await login(page, "adopter");
  await page.goto("/rehome");
  await expect(page.locator("[name=place]")).toHaveCount(0);
  await expect(page.locator("[name=address]")).toBeVisible();
  await expect(
    page.getByRole("link", { name: /前往收容所送養|Go to shelter listing/ }),
  ).toHaveAttribute("href", "/shelter/pets/new");
  for (const [id, name, shelter] of [
    ["007", "小墨", "山邊動物之家"],
    ["061", "布丁寶", "木棉小屋"],
  ]) {
    await page.goto("/adopt/pet-" + id + "/apply");
    for (const [i, g] of applicationGroups.entries()) {
      for (const f of g.fields) {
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
        const c = page.locator("[name=" + f.key + "]");
        if (f.key === "petsCount") {
          await expect(page.locator('textarea[name="pets"]')).toHaveCount(0);
          await expect(
            page.locator('input[type="hidden"][name="pets"]'),
          ).toHaveCount(1);
          await c.selectOption("0");
          await expect(
            page.locator('input[type="hidden"][name="pets"]'),
          ).toHaveValue("無");
          continue;
        }
        if (f.values) await c.selectOption(f.values.length > 1 ? "1" : "0");
        else if (f.input === "checkbox") {
          if (id === "007" && (f.key === "pledge5" || f.key === "pledge6"))
            continue;
          await c.check();
        } else
          await c.fill(
            f.key === "email"
              ? "test@example.org"
              : f.key === "phone"
                ? "0912345678"
                : f.input === "number"
                  ? "4"
                  : f.key === "name" || f.key === "signature"
                    ? "Demo Applicant"
                    : id === "007" && f.key === "future"
                      ? "12345"
                      : "Demo care plan",
          );
      }
      if (i === 4) {
        const png = await sharp({
          create: { width: 64, height: 64, channels: 3, background: "white" },
        })
          .png()
          .toBuffer();
        const f = {
          name: "Pic_1.png",
          mimeType: id === "007" ? "image/png" : "application/octet-stream",
          buffer: Buffer.concat([png, Buffer.alloc(1204 - png.length)]),
        };
        await page.locator("input[type=file][multiple]").setInputFiles(f);
        await expect(page.getByText("已上傳 1/6")).toBeVisible();
        const path = await page
          .locator('a[href^="/api/adoption/attachments/"]')
          .first()
          .getAttribute("href");
        expect((await page.request.get(path!)).status()).toBe(200);
      }
      await page
        .getByRole("button", {
          name: i === 8 ? "送出申請" : "下一步",
          exact: true,
        })
        .click();
    }
    await page.waitForURL("**/me/applications");
    await expect(
      page.locator("article").filter({ hasText: name }),
    ).toContainText(shelter);
  }
  const ctx = await browser.newContext({ baseURL });
  const p = await ctx.newPage();
  await login(p, "staff");
  await expect(p.locator("main")).toContainText("木棉小屋");
  await expect(
    p
      .locator('a[href^="/shelter/applications/"]')
      .filter({ hasText: "布丁寶" }),
  ).toHaveCount(1);
  await expect(
    p.locator('a[href^="/shelter/applications/"]').filter({ hasText: "小墨" }),
  ).toHaveCount(0);
  for (const route of [
    "applications",
    "supplies",
    "donations",
    "followups",
    "pets/new",
  ]) {
    const path = "/shelter/" + route;
    try {
      await p.goto(path);
    } catch (err) {
      if (
        !(err instanceof Error) ||
        !err.message.includes("net::ERR_ABORTED")
      ) {
        throw err;
      }
      await p.goto(path);
    }
    await expect(p).toHaveURL(new RegExp(`${path}(?:\\?|$)`));
    await expect(p.locator('main a[href="/shelter"]')).toHaveCount(1);
  }
  await p.goto("/shelter/applications?pet=布丁寶");
  await expect(p.locator("article")).toHaveCount(1);
  await expect(p.locator("article")).toContainText("布丁寶");
  await p.goto("/shelter/applications?pet=小墨&pet=布丁寶");
  await expect(p.locator("article")).toHaveCount(0);
  await page.goto("/me");
  await expect(
    page.locator('li a[href="/me/applications"]').first(),
  ).toBeVisible();
  await p.goto("/me");
  await expect(
    p.locator('li a[href="/shelter/applications"]').first(),
  ).toBeVisible();
  await ctx.close();
  const newStaff = await browser.newContext({ baseURL });
  const assigned = await newStaff.newPage();
  await assigned.goto("/auth/register");
  const staffName = "測試審核員" + Date.now();
  await assigned.fill("[name=name]", staffName);
  await assigned.fill(
    "[name=email]",
    "routing-" + Date.now() + "@example.test",
  );
  await assigned.fill("[name=password]", "Only-for-tests-123");
  await fillMemberBasic(assigned);
  await assigned.check("[name=consent]");
  await assigned.getByRole("button", { name: "建立帳號" }).click();
  await assigned.waitForURL("**/me");
  const adm = await browser.newContext({ baseURL });
  const admin = await adm.newPage();
  await login(admin, "admin");
  const alert = admin.locator('a[href*="shelterId=shelter-2"]');
  await expect(alert).toBeVisible();
  await alert.click();
  await expect(admin).toHaveURL(/shelterId=shelter-2/);
  await expect(admin.locator('#staff select[name="shelterId"]')).toHaveValue(
    "shelter-2",
  );
  await expect(admin.locator('#staff select[name="id"]')).toHaveValue("");
  await admin
    .locator('#staff select[name="id"]')
    .selectOption({ label: staffName });
  await admin.locator("#staff form button").click();
  await expect(alert).toHaveCount(0);
  await assigned.goto("/shelter/applications");
  await expect(
    assigned.getByRole("link", { name: "小墨", exact: true }),
  ).toBeVisible();
  await expect(
    assigned.getByRole("link", { name: "布丁寶", exact: true }),
  ).toHaveCount(0);
  await newStaff.close();
  const access = async (mode: string) => {
    await admin.locator('#staff select[name="id"]').selectOption("demo-staff");
    await admin
      .locator('#staff select[name="shelterId"]')
      .selectOption("shelter-2");
    await admin.locator('#staff select[name="access"]').selectOption(mode);
    await Promise.all([
      admin.waitForResponse(
        (r) =>
          r.url().includes("/admin") &&
          r.request().method() === "POST" &&
          r.ok(),
      ),
      admin.locator("#staff form button").click(),
    ]);
  };
  await access("grant");
  const multi = await browser.newContext({ baseURL });
  const manager = await multi.newPage();
  await login(manager, "staff");
  const picker = manager.locator("#activeShelter");
  await expect(picker).toHaveValue("shelter-1");
  await expect(picker.locator("option")).toHaveCount(2);
  await expect(picker.locator('option[value="shelter-2"]')).toContainText(
    "1 筆未結案",
  );
  await picker.selectOption("shelter-2");
  await manager.getByRole("button", { name: "切換收容所" }).click();
  await expect(
    manager.locator("main header span").first(),
  ).toHaveText("山邊動物之家");
  await manager.goto("/shelter/applications");
  await expect(manager.locator("article")).toContainText(["小墨"]);
  await expect(
    manager.locator("article").filter({ hasText: "布丁寶" }),
  ).toHaveCount(0);
  await manager.getByRole("link", { name: "小墨", exact: true }).first().click();
  await expect(
    manager.locator(".flow-warning").filter({ hasText: "福祉承諾" }),
  ).toBeVisible();
  await expect(
    manager
      .locator(".flow-warning")
      .filter({ hasText: "未來照顧計畫過於簡略" }),
  ).toBeVisible();
  await expect(manager.locator("main")).not.toContainText("規則建議：可考慮核准");
  await page.goto("/me/applications");
  const inkCard = page
    .locator("article")
    .filter({ hasText: "小墨" })
    .first();
  await inkCard.locator("summary").click();
  await inkCard.getByText("確認撤回").click();
  await expect(inkCard).toContainText("已撤回");
  await manager.goto("/shelter");
  await expect(
    manager.locator('#activeShelter option[value="shelter-2"]'),
  ).toContainText("0 筆未結案");
  await expect(
    manager
      .locator("li")
      .filter({
        has: manager.locator('a[href^="/shelter/applications/"]', {
          hasText: "小墨",
        }),
      }),
  ).toContainText("已撤回");
  await access("revoke");
  await manager.goto("/shelter");
  await expect(picker).toHaveCount(0);
  await manager.goto("/shelter/applications");
  await expect(manager.locator("article")).toContainText(["布丁寶"]);
  await expect(
    manager.locator("article").filter({ hasText: "小墨" }),
  ).toHaveCount(0);
  await multi.close();
  await adm.close();
});
test("current and prior cards", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/discover");
  const first = page.locator(".deck-info h2 a");
  await expect(first).toBeVisible();
  const href = await first.getAttribute("href");
  await page.getByRole("button", { name: "喜歡", exact: true }).click();
  await expect(page.locator('.deck-last a[href^="/pets/"]')).toHaveAttribute(
    "href",
    href!,
  );
  await expect(first).not.toHaveAttribute("href", href!);
  const detail = page.locator(".deck-info a").filter({ hasText: "詳情" });
  await expect(detail).toHaveAttribute(
    "href",
    (await first.getAttribute("href"))!,
  );
  await detail.click();
  await expect(page).toHaveURL(/\/pets\//);
});
