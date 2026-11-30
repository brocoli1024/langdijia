import { readFile, stat } from "node:fs/promises";
import path from "node:path";
import { z } from "zod";
const asset = z.string().max(200).optional().nullable();
const manifestSchema = z.object({
  src: asset,
  webm: asset,
  poster: asset,
  captions: asset,
  aiGenerated: z.boolean(),
});
async function publicAsset(
  value: string | null | undefined,
  extensions: string[],
  allowArt = false,
) {
  if (!value) return undefined;
  const url = value.startsWith("/") ? value : "/videos/" + value;
  if (
    !/^\/(videos|art)\/[a-zA-Z0-9_.-]+$/.test(url) ||
    (!allowArt && !url.startsWith("/videos/")) ||
    !extensions.includes(path.extname(url).toLowerCase())
  )
    return undefined;
  try {
    const file = await stat(path.join(process.cwd(), "public", url.slice(1)));
    return file.isFile() && file.size > 0 ? url : undefined;
  } catch {
    return undefined;
  }
}
export async function readMedia() {
  try {
    const data = manifestSchema.parse(
      JSON.parse(
        await readFile(
          (process.env.NODE_ENV !== "production" &&
            process.env.PAWMATCH_E2E_PROMO_MANIFEST) ||
            path.join(process.cwd(), "public/videos/manifest.json"),
          "utf8",
        ),
      ),
    );
    const [src, webm, poster, captions] = await Promise.all([
      publicAsset(data.src, [".mp4"]),
      publicAsset(data.webm, [".webm"]),
      publicAsset(
        data.poster,
        [".png", ".jpg", ".jpeg", ".webp", ".svg"],
        true,
      ),
      publicAsset(data.captions, [".vtt"]),
    ]);
    if (!src && !webm) return null;
    const file = await stat(
      path.join(process.cwd(), "public", (src || webm)!.slice(1)),
    );
    return {
      src,
      webm,
      poster,
      captions,
      aiGenerated: data.aiGenerated,
      uploadedAt: file.mtime.toISOString(),
    };
  } catch {
    return null;
  }
}
export type PromoMedia = Awaited<ReturnType<typeof readMedia>>;
