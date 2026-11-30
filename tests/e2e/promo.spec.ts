import { test, expect } from "@playwright/test";
import { copyFile, rm, writeFile } from "node:fs/promises";
import path from "node:path";

test("switches between a fallback storyboard and a local captioned campaign video", async ({
  page,
}) => {
  const folder = path.join(process.cwd(), "public/videos");
  const manifest = process.env.PAWMATCH_E2E_PROMO_MANIFEST;
  if (!manifest)
    throw new Error("Missing isolated campaign manifest for this test run.");
  const fixture = path.join(folder, "fixture-" + process.pid + ".webm");
  try {
    await writeFile(
      manifest,
      JSON.stringify({ src: "/videos/no-such-film.mp4", aiGenerated: true }),
    );
    await page.emulateMedia({ reducedMotion: "reduce" });
    await page.goto("/promo");
    await expect(page.getByLabel("靜態分鏡")).toBeVisible();
    await expect(
      page.locator('script[type="application/ld+json"]'),
    ).toHaveCount(0);
    await copyFile(
      path.join(process.cwd(), "tests/fixtures/promo.webm"),
      fixture,
    );
    await writeFile(
      manifest,
      JSON.stringify({
        webm: "/videos/" + path.basename(fixture),
        poster: "/art/companions.svg",
        captions: "/videos/zh-TW.vtt",
        aiGenerated: true,
      }),
    );
    await page.reload();
    const video = page.locator("video");
    await expect(video).toBeVisible();
    await expect
      .poll(() => video.evaluate((el) => (el as HTMLVideoElement).readyState))
      .toBeGreaterThanOrEqual(2);
    await expect(video.locator("track")).toHaveAttribute("kind", "captions");
    const metadata = JSON.parse(
      (await page
        .locator('script[type="application/ld+json"]')
        .textContent()) || "{}",
    );
    expect(metadata["@type"]).toBe("VideoObject");
    expect(new URL(metadata.contentUrl).pathname).toBe(
      "/videos/" + path.basename(fixture),
    );
  } finally {
    await rm(manifest, { force: true });
    await rm(fixture, { force: true });
  }
});
