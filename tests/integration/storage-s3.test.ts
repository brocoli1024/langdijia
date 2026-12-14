import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { createHash } from "node:crypto";
import sharp from "sharp";
import { createStorage } from "../../src/server/adoption/attachments";
const config = {
  STORAGE_PROVIDER: "s3",
  S3_ENDPOINT: "https://objects.example.test/storage",
  S3_BUCKET: "private-demo",
  S3_REGION: "test-region-1",
  S3_ACCESS_KEY_ID: "example-access",
  S3_SECRET_ACCESS_KEY: "example-secret",
  S3_SESSION_TOKEN: "temporary-token",
};
let directory: string;
beforeEach(async () => {
  directory = await mkdtemp(path.join(tmpdir(), "paw-storage-"));
});
afterEach(async () => {
  await rm(directory, { recursive: true, force: true });
});
async function photo() {
  const bytes = await sharp({
    create: { width: 1800, height: 200, channels: 3, background: "white" },
  })
    .withMetadata({ orientation: 3 })
    .jpeg()
    .toBuffer();
  return new File([new Uint8Array(bytes)], "private-home.jpg", {
    type: "image/jpeg",
  });
}

it("sanitizes both backends identically, signs S3 requests, and retains access across provider changes", async () => {
  const objects = new Map<string, ArrayBuffer>();
  const transport = vi.fn(async (r: Request) => {
    const pathname = new URL(r.url).pathname;
    expect(pathname).toMatch(
      /^\/storage\/private-demo\/attachments\/[a-f0-9-]+\.webp$/,
    );
    expect(r.headers.get("authorization")).toMatch(
      /^AWS4-HMAC-SHA256 Credential=example-access\/\d{8}\/test-region-1\/s3\/aws4_request, SignedHeaders=.*Signature=[a-f0-9]{64}$/,
    );
    expect(r.headers.get("x-amz-security-token")).toBe("temporary-token");
    expect(r.redirect).toBe("error");
    const payload = await r.arrayBuffer();
    expect(r.headers.get("x-amz-content-sha256")).toBe(
      createHash("sha256").update(new Uint8Array(payload)).digest("hex"),
    );
    if (r.method === "PUT") {
      expect(r.headers.get("content-length")).toBe(String(payload.byteLength));
      expect(r.headers.get("content-type")).toBe("image/webp");
      objects.set(pathname, payload);
      return new Response(null, { status: 200 });
    }
    if (r.method === "GET")
      return new Response(objects.get(pathname) ?? null, {
        status: objects.has(pathname) ? 200 : 404,
      });
    return new Response(null, { status: objects.delete(pathname) ? 204 : 404 });
  });
  const local = createStorage({}, directory, transport),
    remote = createStorage(config, directory, transport);
  const input = await photo(),
    a = await local.save(input);
  expect(transport).not.toHaveBeenCalled();
  const b = await remote.save(input);
  expect(b.storageKey).toMatch(/^s3\//);
  const switched = createStorage(
    { ...config, STORAGE_PROVIDER: "local" },
    directory,
    transport,
  );
  const bytes = await switched.read(b.storageKey);
  expect(bytes).toEqual(await remote.read(a.storageKey));
  expect(bytes.length).toBe(b.size);
  const meta = await sharp(bytes).metadata();
  expect(meta.width).toBe(1600);
  expect(meta.format).toBe("webp");
  expect(meta.exif).toBeUndefined();
  await switched.remove(b.storageKey);
  await switched.remove(b.storageKey);
  await expect(switched.read(b.storageKey)).rejects.toMatchObject({
    code: "ENOENT",
  });
  await local.remove(a.storageKey);
});
it("does not log private data when object storage rejects the request", async () => {
  const log = vi.spyOn(console, "error").mockImplementation(() => {});
  try {
    const store = createStorage(
      config,
      directory,
      async () =>
        new Response("<Code>AccessDenied</Code><Message>private</Message>", {
          status: 403,
        }),
    );
    await expect(store.save(await photo())).rejects.toMatchObject({
      code: "ESTORAGE",
    });
    expect(log).toHaveBeenCalledWith(
      "Storage request failed",
      "PUT",
      403,
      "AccessDenied",
    );
    expect(JSON.stringify(log.mock.calls)).not.toContain("private");
  } finally {
    log.mockRestore();
  }
});
it("rejects invalid input, unsafe keys, redirects and bad settings before exposing a file", async () => {
  const transport = vi.fn(
    async () => new Response("sensitive provider message", { status: 403 }),
  );
  const s = createStorage(config, directory, transport);
  await expect(
    s.save(new File(["not a photo"], "receipt.webp", { type: "image/webp" })),
  ).rejects.toThrow();
  for (const key of ["s3/../photo.webp", "../file", "s3/invalid.webp"]) {
    await expect(s.read(key)).rejects.toThrow("Invalid storage key");
    await expect(s.remove(key)).rejects.toThrow("Invalid storage key");
  }
  const input = await photo();
  await expect(
    createStorage(
      { ...config, S3_ENDPOINT: "http://example.test" },
      directory,
      transport,
    ).save(input),
  ).rejects.toThrow("HTTPS");
  await expect(
    createStorage(
      { ...config, S3_BUCKET: "../private" },
      directory,
      transport,
    ).save(input),
  ).rejects.toThrow("S3_BUCKET");
  await expect(
    createStorage({ STORAGE_PROVIDER: "s3" }, directory, transport).save(input),
  ).rejects.toThrow("Missing S3");
  expect(transport).not.toHaveBeenCalled();
  await expect(s.save(input)).rejects.toThrow(
    "S3 storage request failed (403)",
  );
});
