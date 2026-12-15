import sharp from "sharp";
import path from "node:path";
import { mkdir, readFile, writeFile, unlink } from "node:fs/promises";
import { createHash, randomUUID } from "node:crypto";
import { AwsClient } from "aws4fetch";

export interface StorageProvider {
  save(
    file: File,
    preset?: "album" | "thumbnail",
  ): Promise<{ storageKey: string; size: number; mime: string }>;
  read(key: string): Promise<Buffer>;
  remove(key: string): Promise<void>;
}

const pngFallbackMimes = new Set([
  "",
  "application/octet-stream",
  "image/x-png",
]);

function invalidImageError(message: string, cause?: unknown) {
  return Object.assign(new Error(message, cause ? { cause } : undefined), {
    code: "EINVALID_IMAGE",
  });
}

export function isInvalidImageError(err: unknown): boolean {
  if (!(err instanceof Error)) return false;
  return (
    (err as { code?: string }).code === "EINVALID_IMAGE" ||
    err.message === "Unsupported image" ||
    err.message === "Invalid image"
  );
}

async function sanitize(file: File, preset?: "album" | "thumbnail") {
  const types: Record<string, string> = {
    jpg: "image/jpeg",
    jpeg: "image/jpeg",
    png: "image/png",
    webp: "image/webp",
  };
  const extension = path.extname(file.name).slice(1).toLowerCase();
  const expected = types[extension];
  const mime = file.type.trim().toLowerCase();
  const mimeAllowed =
    Boolean(expected) &&
    (mime === expected || (extension === "png" && pngFallbackMimes.has(mime)));
  if (
    file.size === 0 ||
    file.size > (preset ? 8 * 1024 * 1024 : 4_000_000) ||
    !mimeAllowed
  )
    throw invalidImageError("Unsupported image");
  try {
    const decoded = sharp(Buffer.from(await file.arrayBuffer()), {
      limitInputPixels: 24_000_000,
    });
    if ("image/" + (await decoded.metadata()).format !== expected)
      throw invalidImageError("Invalid image");
    return await decoded
      .rotate()
      .resize({
        width: preset === "thumbnail" ? 420 : 1600,
        height: preset === "thumbnail" ? 420 : 1600,
        fit: "inside",
        withoutEnlargement: true,
      })
      .webp()
      .toBuffer();
  } catch (err) {
    if (isInvalidImageError(err)) throw err;
    throw invalidImageError("Invalid image", err);
  }
}

type Settings = Record<string, string | undefined>;
type Transport = (request: Request) => Promise<Response>;

function connect(env: Settings, transport: Transport) {
  const {
    S3_ENDPOINT,
    S3_BUCKET,
    S3_REGION,
    S3_ACCESS_KEY_ID,
    S3_SECRET_ACCESS_KEY,
    S3_SESSION_TOKEN,
  } = env;
  if (
    !S3_ENDPOINT ||
    !S3_BUCKET ||
    !S3_REGION ||
    !S3_ACCESS_KEY_ID ||
    !S3_SECRET_ACCESS_KEY
  )
    throw Error("Missing S3 storage configuration");
  const endpoint = new URL(S3_ENDPOINT);
  if (
    endpoint.protocol !== "https:" ||
    endpoint.username ||
    endpoint.password ||
    endpoint.search ||
    endpoint.hash
  )
    throw Error("S3_ENDPOINT requires an HTTPS endpoint");
  if (
    !/^[a-z0-9][a-z0-9.-]{1,61}[a-z0-9]$/.test(S3_BUCKET) ||
    S3_BUCKET.includes("..")
  )
    throw Error("Invalid S3_BUCKET");
  const client = new AwsClient({
    service: "s3",
    region: S3_REGION,
    accessKeyId: S3_ACCESS_KEY_ID,
    secretAccessKey: S3_SECRET_ACCESS_KEY,
    sessionToken: S3_SESSION_TOKEN,
  });
  return async (
    method: "PUT" | "GET" | "DELETE",
    object: string,
    bytes?: Buffer,
  ) => {
    const url = new URL(endpoint);
    url.pathname =
      endpoint.pathname.replace(/\/$/, "") +
      "/" +
      S3_BUCKET +
      "/attachments/" +
      object;
    const headers: Record<string, string> = {
      "x-amz-content-sha256": createHash("sha256")
        .update(bytes ?? "")
        .digest("hex"),
    };
    if (bytes) {
      headers["Content-Type"] = "image/webp";
      headers["Content-Length"] = String(bytes.length);
    }
    const signed = await client.sign(url.href, {
      method,
      headers,
      body: bytes ? new Uint8Array(bytes) : undefined,
      redirect: "error",
      signal: AbortSignal.timeout(20_000),
    });
    const response = await transport(signed).catch((err) => {
      const code = err?.cause?.code;
      console.error(
        "Storage transport failed",
        method,
        typeof code === "string" && /^[A-Z_0-9]{1,40}$/.test(code)
          ? code
          : "network",
      );
      throw Object.assign(Error("Storage unavailable"), { code: "ESTORAGE" });
    });
    if (!response.ok && !(method === "DELETE" && response.status === 404)) {
      const detail = (await response.text().catch(() => "")).match(
        /<Code>([a-zA-Z0-9]{1,48})<\/Code>/,
      )?.[1];
      if (response.status !== 404)
        console.error(
          "Storage request failed",
          method,
          response.status,
          detail ?? "unknown",
        );
      throw Object.assign(
        Error("S3 storage request failed (" + response.status + ")"),
        { code: response.status === 404 ? "ENOENT" : "ESTORAGE" },
      );
    }
    if (method !== "GET") await response.body?.cancel();
    return response;
  };
}

export function createStorage(
  env: Settings = process.env,
  directory = path.resolve(env.PAW_DATA_DIR || ".data", "uploads"),
  transport: Transport = async (request) =>
    fetch(request.url, {
      method: request.method,
      headers: request.headers,
      body: request.body ? await request.arrayBuffer() : undefined,
      redirect: "error",
      signal: request.signal,
      cache: "no-store",
    }),
): StorageProvider {
  let connection: ReturnType<typeof connect> | undefined;
  const remote = () => (connection ??= connect(env, transport));
  function locate(key: string) {
    const match =
      /^(s3\/)?([a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}\.webp)$/.exec(
        key,
      );
    if (!match) throw Error("Invalid storage key");
    return { remote: Boolean(match[1]), name: match[2] };
  }
  return {
    async save(file, preset) {
      const provider = env.STORAGE_PROVIDER || "local";
      if (provider !== "local" && provider !== "s3")
        throw Error("Unsupported STORAGE_PROVIDER");
      const bytes = await sanitize(file, preset);
      const name = randomUUID() + ".webp";
      if (provider === "s3") await remote()("PUT", name, bytes);
      else {
        await mkdir(directory, { recursive: true });
        await writeFile(path.join(directory, name), bytes, {
          mode: 0o600,
          flag: "wx",
        });
      }
      return {
        storageKey: (provider === "s3" ? "s3/" : "") + name,
        size: bytes.length,
        mime: "image/webp",
      };
    },
    async read(key) {
      const object = locate(key);
      if (!object.remote) return readFile(path.join(directory, object.name));
      return Buffer.from(
        await (await remote()("GET", object.name)).arrayBuffer(),
      );
    },
    async remove(key) {
      const object = locate(key);
      if (object.remote) await remote()("DELETE", object.name);
      else await unlink(path.join(directory, object.name));
    },
  };
}

export const storage = createStorage();
