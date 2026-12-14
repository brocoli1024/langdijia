import sharp from "sharp";
import { storage } from "../src/server/adoption/attachments";

async function check() {
  if (process.env.STORAGE_PROVIDER !== "s3") throw new Error("Expected s3");
  const bytes = await sharp({
    create: { width: 8, height: 8, channels: 3, background: "white" },
  })
    .webp()
    .toBuffer();
  const saved = await storage.save(
    new File([new Uint8Array(bytes)], "check.webp", { type: "image/webp" }),
  );
  try {
    if (
      !saved.storageKey.startsWith("s3/") ||
      (await storage.read(saved.storageKey)).length !== saved.size
    )
      throw new Error("Storage read failed");
  } finally {
    await storage.remove(saved.storageKey);
  }
  console.log("Private storage PUT GET DELETE OK");
}

check().catch(() => {
  console.error("Private storage check failed");
  process.exitCode = 1;
});
