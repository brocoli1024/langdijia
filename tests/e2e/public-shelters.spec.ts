import { test, expect } from "@playwright/test";

const DEMO_ADOPTER_EMAIL = "adopter@example.com";
const EXPECTED_SHELTER_ORDER = [
  "shelter-5",
  "shelter-2",
  "shelter-3",
  "shelter-1",
  "shelter-4",
];

test("volunteer and donate pages list only verified public shelters in name order and guard direct fund links", async ({
  page,
}) => {
  await page.goto("/volunteer");
  await page.waitForURL((url) => url.pathname === "/auth/login");

  await page.locator("[name=email]").fill(DEMO_ADOPTER_EMAIL);
  await page.locator("[name=password]").fill("Passw0rd!demo");
  await page.locator("form button").click();
  await page.waitForURL((url) => url.pathname === "/volunteer");

  const options = page.locator('select[name="shelterId"] option');
  const optionValues = await options.evaluateAll((els) =>
    els.map((el) => (el as HTMLOptionElement).value),
  );
  const optionTexts = await options.allInnerTexts();

  expect(optionValues).not.toContain("e2e-handoff-shelter");
  expect(optionTexts.join(" ")).not.toContain("會員送養");
  expect(
    optionValues.filter((id) => EXPECTED_SHELTER_ORDER.includes(id)),
  ).toEqual(EXPECTED_SHELTER_ORDER);

  await page.goto("/donate");
  await expect(page.locator("main form")).toHaveCount(0);

  const fundLinks = page.locator('a[href^="/funds/"]');
  const fundHrefs = await fundLinks.evaluateAll((els) =>
    els.map((el) => el.getAttribute("href") ?? ""),
  );
  const fundTexts = await fundLinks.allInnerTexts();

  expect(fundHrefs).not.toContain("/funds/e2e-handoff-shelter");
  expect(fundTexts.join(" ")).not.toContain("會員送養");
  expect(
    fundHrefs.filter((href) =>
      EXPECTED_SHELTER_ORDER.includes(href.slice("/funds/".length)),
    ),
  ).toEqual(EXPECTED_SHELTER_ORDER.map((id) => "/funds/" + id));

  const validFundResponse = await page.goto("/funds/shelter-1");
  expect(validFundResponse?.status()).toBe(200);
  await expect(page.getByRole("heading", { level: 1 })).toContainText(
    /木棉小屋|Kapok Cottage/,
  );

  const memberListingFundResponse = await page.goto(
    "/funds/e2e-handoff-shelter",
  );
  expect(memberListingFundResponse?.status()).toBe(404);
  await expect(page.locator("body")).not.toContainText("會員送養");

  const missingFundResponse = await page.goto("/funds/nonexistent-shelter-id");
  expect(missingFundResponse?.status()).toBe(404);
});
