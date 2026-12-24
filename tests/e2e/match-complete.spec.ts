import { test, expect } from "@playwright/test";
test("complete lifestyle questionnaire persists all answers", async ({
  page,
}) => {
  await page.goto("/auth/login");
  await page.locator("[name=email]").fill("adopter@example.com");
  await page.locator("[name=password]").fill("Passw0rd!demo");
  await page.locator("form button").click();
  await page.waitForURL("**/me");
  await page.goto("/match");
  for (const width of [390, 1000]) {
    await page.setViewportSize({ width, height: 850 });
    const gap = await page
      .locator(".flow-actions")
      .evaluate(
        (el) =>
          el.getBoundingClientRect().top -
          document.querySelector(".flow-fields")!.getBoundingClientRect()
            .bottom,
      );
    expect(gap).toBeGreaterThanOrEqual(20);
  }
  for (let step = 0; step < 5; step++) {
    for (const s of await page.locator("form select").all()) {
      const opts = await s.locator("option").count();
      await s.selectOption({
        index:
          step === 4 &&
          ["independent", "quiet"].includes(
            (await s.getAttribute("name")) || "",
          )
            ? 2
            : Math.min(opts - 1, step === 4 ? 1 : 2),
      });
    }
    if (step === 3)
      for (const checkbox of await page
        .locator("form input[type=checkbox]")
        .all())
        await checkbox.check();
    if (step === 4) {
      await page.route(
        "**/api/match",
        (route) =>
          route.fulfill({
            status: 401,
            contentType: "application/json",
            body: '{"error":"session"}',
          }),
        { times: 1 },
      );
      await page.getByRole("button", { name: "查看配對", exact: true }).click();
      await expect(
        page.getByRole("link", { name: "開啟登入頁" }),
      ).toBeVisible();
      await expect(page.locator("[name=allergy]")).toHaveValue("0");
    }
    await page
      .getByRole("button", {
        name: step === 4 ? "查看配對" : "下一步",
        exact: true,
      })
      .click();
  }
  await expect(page).toHaveURL(/\/match\/result\/[^/?]+/);
  const firstId = new URL(page.url()).pathname.split("/").pop()!;
  expect(firstId).toBeTruthy();
  await expect(page.locator("article")).toHaveCount(5);
  for (const card of await page.locator(".match-card").all()) {
    const href = await card
      .locator('a[href^="/pets/"]')
      .first()
      .getAttribute("href");
    await expect(card.locator("img")).toHaveAttribute(
      "src",
      "/pets/portraits/" + href!.split("/").pop() + ".webp",
    );
  }
  await page.setViewportSize({ width: 390, height: 844 });
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
  ).toBe(true);
  const exported = await (await page.request.get("/me/privacy/export")).json();
  const answers = JSON.parse(exported.lifestyleProfiles.at(-1).answers);
  expect(answers).toMatchObject({
    hours: "1",
    area: "1",
    experience: "1",
    careCheckup: "1",
    quiet: "1",
    allergy: "0",
  });
  await page.getByRole("button", { name: "重新配對", exact: true }).click();
  await page.waitForURL((url) => {
    if (!url.pathname.startsWith("/match/result/")) return false;
    const nextId = url.pathname.split("/").pop();
    return Boolean(nextId && nextId !== firstId);
  });
  const rerunId = new URL(page.url()).pathname.split("/").pop()!;
  expect(rerunId).not.toBe(firstId);
  await expect(page.locator("article")).toHaveCount(5);
  await page.getByRole("link", { name: "修改答案", exact: true }).click();
  await page.waitForURL(
    (url) =>
      url.pathname === "/match" && url.searchParams.get("from") === rerunId,
  );
  await expect(
    page.getByRole("status").filter({ hasText: "已回填第" }),
  ).toBeVisible();
  await expect(page.locator("[name=hours]")).toHaveValue("1");
  await page.getByRole("button", { name: "下一步", exact: true }).click();
  await expect(page.locator("[name=play]")).toHaveValue("1");
  await page.getByRole("button", { name: "下一步", exact: true }).click();
  await expect(page.locator("[name=area]")).toHaveValue("1");
  await page.getByRole("button", { name: "下一步", exact: true }).click();
  await expect(page.locator("[name=experience]")).toHaveValue("1");
  await expect(page.locator("[name=careCheckup]")).toBeChecked();
  await page.getByRole("button", { name: "下一步", exact: true }).click();
  await expect(page.locator("[name=quiet]")).toHaveValue("1");
  await expect(page.locator("[name=allergy]")).toHaveValue("0");
});
