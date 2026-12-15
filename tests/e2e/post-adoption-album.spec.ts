import { expect, test, type Page } from "@playwright/test";
import sharp from "sharp";

async function signIn(page: Page, role: "adopter" | "staff") {
  await page.goto("/auth/login");
  await page
    .locator("[name=email]")
    .fill(
      role === "adopter" ? "album-owner@example.test" : "staff@example.com",
    );
  await page.locator("[name=password]").fill("Passw0rd!demo");
  await page.getByRole("button", { name: "登入", exact: true }).click();
  await expect(page).toHaveURL(role === "staff" ? /\/shelter$/ : /\/me$/);
}

test("photo reminder, three shelter photos, human approval and immediate withdrawal", async ({
  page,
  browser,
  baseURL,
}) => {
  test.setTimeout(240000);
  await signIn(page, "adopter");
  const invitation = page.getByRole("link", { name: "前往成長相簿" }).first();
  await expect(invitation).toHaveAttribute(
    "href",
    "/me/adopted/e2e-album-pet/photos?month=1",
  );
  await invitation.click();
  const bytes = await sharp({
    create: { width: 700, height: 400, channels: 3, background: "#a9b58b" },
  })
    .withMetadata({ orientation: 1 })
    .jpeg()
    .toBuffer();
  const mark = "相簿驗收" + Date.now();
  await page.locator("input[name=photo]").setInputFiles(
    [1, 2, 3].map((i) => ({
      name: "pet-" + i + ".jpg",
      mimeType: "image/jpeg",
      buffer: bytes,
    })),
  );
  for (const i of [0, 1, 2]) {
    await expect(page.locator("[name=visibility" + i + "]")).toHaveValue(
      "SHELTER",
    );
    await page.locator("[name=caption" + i + "]").fill(mark + i);
  }
  await page.getByRole("button", { name: "上傳照片", exact: true }).click();
  const figures = page.locator("#album figure").filter({ hasText: mark });
  await expect(figures).toHaveCount(3);
  const chosen = figures.filter({ hasText: mark + "0" });
  const imageUrl = await chosen.locator("img").getAttribute("src");
  const ownerImage = await page.request.get(imageUrl!);
  expect(ownerImage.status()).toBe(200);
  const metadata = await sharp(await ownerImage.body()).metadata();
  expect(metadata.exif).toBeUndefined();
  expect(metadata.width).toBeLessThanOrEqual(420);
  const staffContext = await browser.newContext({ baseURL }),
    publicContext = await browser.newContext({ baseURL });
  try {
    const shelter = await staffContext.newPage(),
      visitor = await publicContext.newPage();
    await signIn(shelter, "staff");
    await shelter.goto("/shelter/followups");
    await expect(
      shelter.locator("#shelter-albums figure").filter({ hasText: mark }),
    ).toHaveCount(3);
    expect((await visitor.request.get(imageUrl!)).status()).toBe(404);
    await chosen.getByRole("button", { name: "同意並申請公開" }).click();
    await expect(chosen).toContainText("等待公開審核");
    await shelter.reload();
    const reviewedPhoto = shelter
      .locator("#shelter-albums figure")
      .filter({ hasText: mark + "0" });
    const confirmation = reviewedPhoto.locator("[name=reviewed]");
    await confirmation.check();
    await expect(confirmation).toBeChecked();
    await reviewedPhoto.getByRole("button", { name: "核准公開" }).click();
    // The visitor loads a server-rendered snapshot in a separate context.
    // Wait for this photo's review to commit before requesting that snapshot.
    await expect(reviewedPhoto).toContainText("已公開");
    expect((await visitor.request.get(imageUrl!)).status()).toBe(200);
    for (const path of ["/stories", "/pets/e2e-album-pet"]) {
      await visitor.goto(path);
      await expect(
        visitor.getByText(mark + "0", { exact: true }),
      ).toBeVisible();
      await expect(visitor.getByText(mark + "1", { exact: true })).toHaveCount(
        0,
      );
    }
    await page.reload();
    await chosen
      .getByRole("button", { name: "撤回公開，僅分享給收容所" })
      .click();
    await expect(chosen).toContainText("自己與原收容所");
    expect((await visitor.request.get(imageUrl!)).status()).toBe(404);
    for (const path of ["/stories", "/pets/e2e-album-pet"]) {
      await visitor.goto(path);
      await expect(visitor.getByText(mark + "0", { exact: true })).toHaveCount(
        0,
      );
    }
    await chosen.getByRole("button", { name: "設為只有自己" }).click();
    await expect(chosen).toContainText("只有自己");
    expect((await shelter.request.get(imageUrl!)).status()).toBe(404);
  } finally {
    await staffContext.close();
    await publicContext.close();
  }
});
