import credits from "../../src/app/photo-credits/credits.json";
import { it, expect } from "vitest";
import { existsSync } from "node:fs";
import { petPhotos } from "../../src/lib/pet-photos";
it("uses the matching photograph for all 220 seeded profiles", () => {
  for (let i = 1; i <= 220; i++) {
    const id = "pet-" + String(i).padStart(3, "0");
    const photos = petPhotos(
      JSON.stringify(["/pets/" + id + "-0.svg", "/pets/" + id + "-1.svg"]),
    );
    expect(photos).toEqual(["/pets/portraits/" + id + ".webp"]);
    expect(existsSync("public" + photos[0])).toBe(true);
  }
});
it("preserves uploaded galleries and other illustrations", () => {
  const originals = ["/api/rehoming/photo/abc", "/api/pet-art/other/1"];
  expect(petPhotos(JSON.stringify(originals))).toEqual(originals);
});

it("credits a distinct source for each demo portrait", () => {
  expect(new Set(credits.map((c) => c.source)).size).toBe(220);
  for (const c of credits) {
    expect(c.author.trim()).not.toBe("");
    expect(c.url).toMatch(/^https:\/\/creativecommons.org\//);
    expect(existsSync("public/pets/portraits/" + c.id + ".webp")).toBe(true);
  }
});
