import { test, expect, type Page } from "@playwright/test";

async function loginAdopter(page: Page) {
  await page.goto("/auth/login");
  await page.locator("[name=email]").fill("adopter@example.com");
  await page.locator("[name=password]").fill("Passw0rd!demo");
  await page.locator("form button").click();
  await page.waitForURL("**/me");
}

test("complete lifestyle questionnaire persists all answers", async ({
  page,
  browser,
}) => {
  await loginAdopter(page);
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
  // AC2: Verify local draft scope notice and halfway persistence (including 0 and ignore toggle).
  await expect(page.getByText(/暫存於此瀏覽器/)).toBeVisible();
  await page.locator("[name=hours]").selectOption("0");
  await page.locator(".flow-match-summary summary").click();
  await page.locator(".flow-check-row input[type=checkbox]").check();
  await page.goto("/me");
  await page.goto("/match");
  await expect(
    page.getByRole("status").filter({ hasText: /已還原/ }),
  ).toBeVisible();
  await expect(page.locator("[name=hours]")).toHaveValue("0");
  await expect(
    page.locator(".flow-check-row input[type=checkbox]"),
  ).toBeChecked();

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
    if (step === 0) {
      // Deliberately clear an optional select to verify it stays empty after submit & reload.
      await page.locator("[name=trips]").selectOption("");
    }
    if (step === 3) {
      // AC1: patience, noise, shed each keep 5 quantified tiers (+ placeholder option).
      for (const [name, unit] of [
        ["patience", "分鐘"],
        ["noise", "分鐘"],
        ["shed", "次"],
      ] as const) {
        const options = page.locator(`[name=${name}] option`);
        await expect(options).toHaveCount(6);
        const texts = await options.allTextContents();
        for (const label of texts.slice(1)) {
          expect(label).toContain(unit);
        }
      }
      for (const checkbox of await page
        .locator("form input[type=checkbox]")
        .all())
        await checkbox.check();
      // Leave one multi-select checkbox unchecked to verify mixed checked/unchecked persistence.
      await page.locator("[name=skill1]").uncheck();
    }
    if (step === 4) {
      await page.route(
        /\/api\/match(?:\?.*)?$/,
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
      await page.route(
        /\/api\/match(?:\?.*)?$/,
        async (route) => {
          await new Promise((r) => setTimeout(r, 350));
          await route.continue();
        },
        { times: 1 },
      );
    }
    const submitBtn = page.getByRole("button", {
      name: step === 4 ? "查看配對" : "下一步",
      exact: true,
    });
    await submitBtn.click();
    if (step === 4) {
      const waitingBtn = page.getByRole("button", {
        name: /規則配對中…|AI 配對中…|Rules matching…|AI matching…/,
      });
      await expect(waitingBtn).toBeDisabled();
      await expect(waitingBtn).toHaveAttribute("aria-busy", "true");
    }
  }
  await expect(page).toHaveURL(/\/match\/result\/[^/?]+/);
  const firstId = new URL(page.url()).pathname.split("/").pop()!;
  expect(firstId).toBeTruthy();
  await expect(page.locator("article")).toHaveCount(5);
  const firstPetIds: string[] = [];
  for (const card of await page.locator(".match-card").all()) {
    const href = await card
      .locator('a[href^="/pets/"]')
      .first()
      .getAttribute("href");
    const petId = href!.split("/").pop()!;
    firstPetIds.push(petId);
    await expect(card.locator("img")).toHaveAttribute(
      "src",
      "/pets/portraits/" + petId + ".webp",
    );
  }
  // AC4: Verify scores are valid integers within 0..100 and not blindly all-100.
  const scoreTexts = await page.locator(".match-score strong").allTextContents();
  const scores = scoreTexts.map((txt) => Number(txt.replace("%", "").trim()));
  expect(scores).toHaveLength(5);
  for (const sc of scores) {
    expect(Number.isInteger(sc)).toBe(true);
    expect(sc).toBeGreaterThanOrEqual(0);
    expect(sc).toBeLessThanOrEqual(100);
  }
  expect(scores.some((sc) => sc < 100)).toBe(true);

  // AC3: Verify separated priority picks vs all match results and score-band filtering without AI rerun.
  await expect(page.locator("#priority-picks")).toBeVisible();
  await expect(page.locator("#all-rankings")).toBeVisible();
  await expect(page.locator(".match-source-badges")).toContainText(
    /評分來源：規則評分|Scoring: Rules-based scoring/,
  );
  await expect(page.locator(".match-source-badges")).toContainText(
    /解釋來源：規則說明|Explanations: Rules-based notes/,
  );
  await expect(
    page.getByRole("heading", {
      level: 2,
      name: /規則優先推薦|Rules priority picks/,
    }),
  ).toBeVisible();
  await expect(
    page.getByRole("heading", { level: 2, name: /所有配對結果|All match results/ }),
  ).toBeVisible();
  const bandButtons = page.locator("[data-band]");
  await expect(bandButtons).toHaveCount(6);
  const bandCounts: Record<string, number> = {};
  for (const btn of await bandButtons.all()) {
    const id = (await btn.getAttribute("data-band"))!;
    const count = Number(await btn.getAttribute("data-band-count"));
    expect(Number.isInteger(count) && count >= 0).toBe(true);
    bandCounts[id] = count;
  }
  const sumBands =
    bandCounts["100"] +
    bandCounts["90-99"] +
    bandCounts["80-89"] +
    bandCounts["70-79"] +
    bandCounts["below-70"];
  expect(sumBands).toBe(bandCounts.all);
  expect(bandCounts.all).toBeGreaterThanOrEqual(5);

  const parsedInitialAllScores: number[] = [];
  for (const el of await page
    .locator("#all-rankings .all-ranking-score")
    .all()) {
    parsedInitialAllScores.push(Number(await el.getAttribute("data-score")));
  }
  expect(parsedInitialAllScores.length).toBeGreaterThan(0);
  for (let i = 1; i < parsedInitialAllScores.length; i++) {
    expect(parsedInitialAllScores[i]).toBeLessThanOrEqual(
      parsedInitialAllScores[i - 1],
    );
  }

  // Watch network to confirm score-band filtering never triggers AI rerun endpoints.
  const matchApiCalls: string[] = [];
  const onRequest = (req: { url: () => string }) => {
    const reqUrl = req.url();
    if (reqUrl.includes("/api/match")) {
      matchApiCalls.push(reqUrl);
    }
  };
  page.on("request", onRequest);

  const nonHundredBands: Array<{
    id: string;
    min: number;
    max: number;
  }> = [
    { id: "90-99", min: 90, max: 99 },
    { id: "80-89", min: 80, max: 89 },
    { id: "70-79", min: 70, max: 79 },
    { id: "below-70", min: 0, max: 69 },
  ];
  const chosenBand = nonHundredBands.find((b) => bandCounts[b.id] > 0);
  expect(chosenBand).toBeTruthy();
  await page.locator(`[data-band="${chosenBand!.id}"]`).click();
  await expect(
    page.locator(`[data-filter-band="${chosenBand!.id}"]`),
  ).toHaveAttribute("aria-pressed", "true");
  const filteredScoreEls = await page
    .locator("#all-rankings .all-ranking-score")
    .all();
  expect(filteredScoreEls.length).toBeGreaterThan(0);
  for (const el of filteredScoreEls) {
    const s = Number(await el.getAttribute("data-score"));
    expect(s).toBeGreaterThanOrEqual(chosenBand!.min);
    expect(s).toBeLessThanOrEqual(chosenBand!.max);
  }

  if (bandCounts["100"] === 0) {
    await page.locator('[data-filter-band="100"]').click();
    await expect(
      page.locator("#all-rankings .all-rankings-list"),
    ).toHaveCount(0);
    await expect(
      page.locator("#all-rankings").getByRole("status").filter({
        hasText: /沒有符合|No currently available/,
      }),
    ).toBeVisible();
  }

  await page.locator('[data-filter-band="all"]').click();
  await expect(
    page.locator('[data-filter-band="all"]'),
  ).toHaveAttribute("aria-pressed", "true");
  const allCountAfterReturn = await page
    .locator("#all-rankings .all-rankings-list > li")
    .count();
  expect(allCountAfterReturn).toBe(Math.min(12, bandCounts.all));
  if (bandCounts.all > 12) {
    await page
      .locator("#all-rankings")
      .getByRole("button", { name: /載入更多|Load more/ })
      .click();
    const loadedMoreCount = await page
      .locator("#all-rankings .all-rankings-list > li")
      .count();
    expect(loadedMoreCount).toBe(Math.min(24, bandCounts.all));
  }
  expect(matchApiCalls).toEqual([]);
  page.off("request", onRequest);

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
    trips: "",
    area: "1",
    experience: "1",
    careCheckup: "1",
    skill1: "0",
    quiet: "1",
    allergy: "0",
  });
  await page.route(
    /\/api\/match\/rerun$/,
    async (route) => {
      await new Promise((r) => setTimeout(r, 350));
      await route.continue();
    },
    { times: 1 },
  );
  await page.getByRole("button", { name: "重新配對", exact: true }).click();
  const rerunWaitingBtn = page.getByRole("button", {
    name: /規則配對中…|AI 配對中…|Rules matching…|AI matching…/,
  });
  await expect(rerunWaitingBtn).toBeDisabled();
  await expect(rerunWaitingBtn).toHaveAttribute("aria-busy", "true");
  await page.waitForURL((url) => {
    if (!url.pathname.startsWith("/match/result/")) return false;
    const nextId = url.pathname.split("/").pop();
    return Boolean(nextId && nextId !== firstId);
  });
  const rerunId = new URL(page.url()).pathname.split("/").pop()!;
  expect(rerunId).not.toBe(firstId);
  await expect(page.locator("article")).toHaveCount(5);
  // AC3: Rerun rotates to unseen pets instead of repeating the exact same 5.
  const rerunPetIds: string[] = [];
  for (const card of await page.locator(".match-card").all()) {
    const href = await card
      .locator('a[href^="/pets/"]')
      .first()
      .getAttribute("href");
    rerunPetIds.push(href!.split("/").pop()!);
  }
  expect([...rerunPetIds].sort()).not.toEqual([...firstPetIds].sort());
  expect(rerunPetIds.some((id) => !firstPetIds.includes(id))).toBe(true);

  // AC2: Cross-context persistence WITHOUT localStorage (fresh browser context, same account).
  const crossCtx = await browser.newContext();
  try {
    const crossPage = await crossCtx.newPage();
    await loginAdopter(crossPage);
    const draftKeysBefore = await crossPage.evaluate(() =>
      Object.keys(window.localStorage).filter((k) =>
        k.startsWith("pawmatch:match-draft:"),
      ),
    );
    expect(draftKeysBefore).toEqual([]);
    // AC1: Before hydration (JS disabled), /match only renders the loading status and no blank fields.
    const preHydrationState = await crossCtx.storageState();
    const noJsCtx = await browser.newContext({
      javaScriptEnabled: false,
      storageState: preHydrationState,
    });
    try {
      const noJsPage = await noJsCtx.newPage();
      await noJsPage.goto("/match");
      const loadingPanel = noJsPage.locator(".flow-panel");
      await expect(loadingPanel).toHaveCount(1);
      await expect(
        loadingPanel.getByRole("status").filter({
          hasText: /正在載入配對問卷…|Loading matching questionnaire…/,
        }),
      ).toBeVisible();
      await expect(loadingPanel.locator("form")).toHaveCount(0);
      await expect(loadingPanel.locator("select, input, textarea")).toHaveCount(
        0,
      );
      await expect(loadingPanel.locator(".flow-match-summary")).toHaveCount(0);
    } finally {
      await noJsCtx.close();
    }
    await crossPage.goto("/match");
    await expect(
      crossPage.locator(".flow-check-row input[type=checkbox]"),
    ).toBeChecked();
    await expect(
      crossPage.getByRole("status").filter({
        hasText: /正在載入配對問卷…|Loading matching questionnaire…/,
      }),
    ).toHaveCount(0);
    await expect(crossPage.locator("[name=hours]")).toHaveValue("1");
    await expect(crossPage.locator("[name=trips]")).toHaveValue("");
    await crossPage.getByRole("button", { name: "下一步", exact: true }).click();
    await expect(crossPage.locator("[name=play]")).toHaveValue("1");
    await crossPage.getByRole("button", { name: "下一步", exact: true }).click();
    await expect(crossPage.locator("[name=area]")).toHaveValue("1");
    await crossPage.getByRole("button", { name: "下一步", exact: true }).click();
    await expect(crossPage.locator("[name=experience]")).toHaveValue("1");
    await expect(crossPage.locator("[name=careCheckup]")).toBeChecked();
    await expect(crossPage.locator("[name=skill1]")).not.toBeChecked();
    await crossPage.getByRole("button", { name: "下一步", exact: true }).click();
    await expect(crossPage.locator("[name=quiet]")).toHaveValue("1");
    await expect(crossPage.locator("[name=allergy]")).toHaveValue("0");

    // Partial edit: return to step 0, update ONLY `hours` to "2", and resubmit without modifying any other field or toggle.
    for (let step = 4; step > 0; step--) {
      await crossPage
        .getByRole("button", { name: "上一步", exact: true })
        .click();
    }
    await crossPage.locator("[name=hours]").selectOption("2");
    for (let step = 0; step < 5; step++) {
      await crossPage
        .getByRole("button", {
          name: step === 4 ? "查看配對" : "下一步",
          exact: true,
        })
        .click();
    }
    await expect(crossPage).toHaveURL(/\/match\/result\/[^/?]+/);
  } finally {
    await crossCtx.close();
  }

  // AC2: Verify partial edit persisted to a third fresh browser context (no localStorage).
  const verifyCtx = await browser.newContext();
  try {
    const verifyPage = await verifyCtx.newPage();
    await loginAdopter(verifyPage);
    await verifyPage.goto("/match");
    await expect(
      verifyPage.locator(".flow-check-row input[type=checkbox]"),
    ).toBeChecked();
    await expect(verifyPage.locator("[name=hours]")).toHaveValue("2");
    await expect(verifyPage.locator("[name=trips]")).toHaveValue("");
    await verifyPage
      .getByRole("button", { name: "下一步", exact: true })
      .click();
    await expect(verifyPage.locator("[name=play]")).toHaveValue("1");
    await verifyPage
      .getByRole("button", { name: "下一步", exact: true })
      .click();
    await expect(verifyPage.locator("[name=area]")).toHaveValue("1");
    await verifyPage
      .getByRole("button", { name: "下一步", exact: true })
      .click();
    await expect(verifyPage.locator("[name=experience]")).toHaveValue("1");
    await expect(verifyPage.locator("[name=careCheckup]")).toBeChecked();
    await expect(verifyPage.locator("[name=skill1]")).not.toBeChecked();
    await verifyPage
      .getByRole("button", { name: "下一步", exact: true })
      .click();
    await expect(verifyPage.locator("[name=quiet]")).toHaveValue("1");
    await expect(verifyPage.locator("[name=allergy]")).toHaveValue("0");
  } finally {
    await verifyCtx.close();
  }

  // AC2: Historical ?from= link still accurately prefills that record (hours stayed "1" on rerunId).
  await page.goto("/match/result/" + encodeURIComponent(rerunId));
  await page.getByRole("link", { name: "修改答案", exact: true }).click();
  await page.waitForURL(
    (url) =>
      url.pathname === "/match" && url.searchParams.get("from") === rerunId,
  );
  await expect(
    page.getByRole("status").filter({ hasText: "已回填第" }),
  ).toBeVisible();
  await expect(page.locator("[name=hours]")).toHaveValue("1");
  await expect(page.locator("[name=trips]")).toHaveValue("");
  await page.getByRole("button", { name: "下一步", exact: true }).click();
  await expect(page.locator("[name=play]")).toHaveValue("1");
  await page.getByRole("button", { name: "下一步", exact: true }).click();
  await expect(page.locator("[name=area]")).toHaveValue("1");
  await page.getByRole("button", { name: "下一步", exact: true }).click();
  await expect(page.locator("[name=experience]")).toHaveValue("1");
  await expect(page.locator("[name=careCheckup]")).toBeChecked();
  await expect(page.locator("[name=skill1]")).not.toBeChecked();
  await page.getByRole("button", { name: "下一步", exact: true }).click();
  await expect(page.locator("[name=quiet]")).toHaveValue("1");
  await expect(page.locator("[name=allergy]")).toHaveValue("0");
});
