import { it, expect } from "vitest";
import sharp from "sharp";
import { storage } from "../../src/server/adoption/attachments";
it.each(["", "application/octet-stream", "image/x-png", "image/png"])(
  "validates PNG contents when the browser reports %s",
  async (type) => {
    const source = sharp({
      create: { width: 64, height: 64, channels: 3, background: "white" },
    });
    const png = await source.clone().png().toBuffer();
    const file = (bytes: Buffer) =>
      new File([new Uint8Array(bytes)], "Pic_1.png", { type });
    const saved = await storage.save(file(png));
    try {
      const meta = await sharp(await storage.read(saved.storageKey)).metadata();
      expect(meta.format).toBe("webp");
      await expect(
        storage.save(file(await source.jpeg().toBuffer())),
      ).rejects.toThrow();
      await expect(
        storage.save(file(Buffer.from("not a PNG"))),
      ).rejects.toThrow();
    } finally {
      await storage.remove(saved.storageKey);
    }
  },
);
it("rejects non-images, mismatched MIME and oversize uploads", async () => {
  await expect(
    storage.save(new File(["invalid"], "x.jpg", { type: "image/jpeg" })),
  ).rejects.toThrow();
  await expect(
    storage.save(
      new File([new Uint8Array(4_000_001)], "x.jpg", { type: "image/jpeg" }),
    ),
  ).rejects.toThrow();
  const png = await sharp({
    create: { width: 4, height: 4, channels: 3, background: "white" },
  })
    .png()
    .toBuffer();
  await expect(
    storage.save(
      new File([new Uint8Array(png)], "x.jpeg", { type: "image/jpeg" }),
    ),
  ).rejects.toThrow();
  await expect(
    storage.save(
      new File([new Uint8Array(png)], "x.exe", { type: "image/png" }),
    ),
  ).rejects.toThrow();
});
it("decodes and re-encodes photos, dropping caller metadata and filenames", async () => {
  const bytes = await sharp({
    create: { width: 4, height: 4, channels: 3, background: "white" },
  })
    .jpeg()
    .withMetadata({ orientation: 3 })
    .toBuffer();
  expect((await sharp(bytes).metadata()).exif).toBeDefined();
  const result = await storage.save(
    new File([new Uint8Array(bytes)], "private-name.jpg", {
      type: "image/jpeg",
    }),
  );
  try {
    expect(result.storageKey).not.toContain("private");
    const meta = await sharp(await storage.read(result.storageKey)).metadata();
    expect(meta.format).toBe("webp");
    expect(meta.exif).toBeUndefined();
  } finally {
    await storage.remove(result.storageKey);
  }
});
