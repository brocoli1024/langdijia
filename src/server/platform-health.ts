import { constants } from "node:fs";
import { access, stat } from "node:fs/promises";
import path from "node:path";
import { createHash } from "node:crypto";
import { AwsClient } from "aws4fetch";
import { db } from "@/server/db";

export interface DatabaseHealth {
  status: "ok" | "error";
  latencyMs: number;
  detailCode: "OK" | "DB_UNAVAILABLE";
}

export interface StorageHealth {
  provider: "local" | "s3" | "unsupported";
  configured: boolean;
  readable: boolean;
  latencyMs: number;
  detailCode:
    | "READABLE"
    | "NOT_INITIALIZED"
    | "NOT_READABLE"
    | "MISSING_CONFIG"
    | "INVALID_CONFIG"
    | "UNSUPPORTED_PROVIDER"
    | "UNREACHABLE"
    | "ACCESS_DENIED";
}

export interface PlatformHealthReport {
  serviceStatus: "ok" | "degraded" | "error";
  checkedAt: string;
  uptimeSeconds: number;
  database: DatabaseHealth;
  storage: StorageHealth;
}

type EnvSettings = Record<string, string | undefined>;
type ReadOnlyFetch = (request: Request) => Promise<Response>;

export interface StorageProbeDeps {
  env?: EnvSettings;
  checkLocalReadable?: (dir: string) => Promise<{
    readable: boolean;
    code: "READABLE" | "NOT_INITIALIZED" | "NOT_READABLE";
  }>;
  transport?: ReadOnlyFetch;
}

async function defaultCheckLocalReadable(dir: string): Promise<{
  readable: boolean;
  code: "READABLE" | "NOT_INITIALIZED" | "NOT_READABLE";
}> {
  try {
    const info = await stat(dir);
    if (!info.isDirectory()) return { readable: false, code: "NOT_READABLE" };
    await access(dir, constants.R_OK);
    return { readable: true, code: "READABLE" };
  } catch (err) {
    const code = (err as NodeJS.ErrnoException | null)?.code;
    if (code === "ENOENT") {
      return { readable: false, code: "NOT_INITIALIZED" };
    }
    return { readable: false, code: "NOT_READABLE" };
  }
}

export function validateS3Config(env: EnvSettings): {
  configured: boolean;
  code: "OK" | "MISSING_CONFIG" | "INVALID_CONFIG";
} {
  const {
    S3_ENDPOINT,
    S3_BUCKET,
    S3_REGION,
    S3_ACCESS_KEY_ID,
    S3_SECRET_ACCESS_KEY,
  } = env;
  if (
    !S3_ENDPOINT ||
    !S3_BUCKET ||
    !S3_REGION ||
    !S3_ACCESS_KEY_ID ||
    !S3_SECRET_ACCESS_KEY
  ) {
    return { configured: false, code: "MISSING_CONFIG" };
  }
  try {
    const endpoint = new URL(S3_ENDPOINT);
    if (
      endpoint.protocol !== "https:" ||
      endpoint.username ||
      endpoint.password ||
      endpoint.search ||
      endpoint.hash
    ) {
      return { configured: false, code: "INVALID_CONFIG" };
    }
  } catch {
    return { configured: false, code: "INVALID_CONFIG" };
  }
  if (
    !/^[a-z0-9][a-z0-9.-]{1,61}[a-z0-9]$/.test(S3_BUCKET) ||
    S3_BUCKET.includes("..")
  ) {
    return { configured: false, code: "INVALID_CONFIG" };
  }
  return { configured: true, code: "OK" };
}

export async function checkDatabaseHealth(
  probe: () => Promise<unknown> = () =>
    db.featureFlag.count(),
): Promise<DatabaseHealth> {
  const started = Date.now();
  try {
    await probe();
    return {
      status: "ok",
      latencyMs: Math.max(0, Date.now() - started),
      detailCode: "OK",
    };
  } catch {
    return {
      status: "error",
      latencyMs: Math.max(0, Date.now() - started),
      detailCode: "DB_UNAVAILABLE",
    };
  }
}

export async function checkStorageHealth(
  deps: StorageProbeDeps = {},
): Promise<StorageHealth> {
  const env = deps.env ?? process.env;
  const started = Date.now();
  const rawProvider = (env.STORAGE_PROVIDER || "local").trim();

  if (rawProvider !== "local" && rawProvider !== "s3") {
    return {
      provider: "unsupported",
      configured: false,
      readable: false,
      latencyMs: Math.max(0, Date.now() - started),
      detailCode: "UNSUPPORTED_PROVIDER",
    };
  }

  if (rawProvider === "local") {
    const uploadDir = path.resolve(env.PAW_DATA_DIR || ".data", "uploads");
    const check = deps.checkLocalReadable ?? defaultCheckLocalReadable;
    try {
      const result = await check(uploadDir);
      return {
        provider: "local",
        configured: true,
        readable: result.readable,
        latencyMs: Math.max(0, Date.now() - started),
        detailCode: result.code,
      };
    } catch {
      return {
        provider: "local",
        configured: true,
        readable: false,
        latencyMs: Math.max(0, Date.now() - started),
        detailCode: "NOT_READABLE",
      };
    }
  }

  const s3Validation = validateS3Config(env);
  if (!s3Validation.configured) {
    return {
      provider: "s3",
      configured: false,
      readable: false,
      latencyMs: Math.max(0, Date.now() - started),
      detailCode:
        s3Validation.code === "MISSING_CONFIG"
          ? "MISSING_CONFIG"
          : "INVALID_CONFIG",
    };
  }

  try {
    const endpoint = new URL(env.S3_ENDPOINT!);
    const probeUrl = new URL(endpoint);
    probeUrl.pathname =
      endpoint.pathname.replace(/\/$/, "") + "/" + env.S3_BUCKET!;
    probeUrl.search = "?list-type=2&max-keys=0&prefix=attachments%2F";

    const client = new AwsClient({
      service: "s3",
      region: env.S3_REGION!,
      accessKeyId: env.S3_ACCESS_KEY_ID!,
      secretAccessKey: env.S3_SECRET_ACCESS_KEY!,
      sessionToken: env.S3_SESSION_TOKEN,
    });
    const signed = await client.sign(probeUrl.href, {
      method: "GET",
      headers: {
        "x-amz-content-sha256": createHash("sha256").update("").digest("hex"),
      },
      redirect: "error",
      signal: AbortSignal.timeout(5_000),
    });
    const transport: ReadOnlyFetch =
      deps.transport ??
      ((request) =>
        fetch(request.url, {
          method: "GET",
          headers: request.headers,
          redirect: "error",
          signal: request.signal,
          cache: "no-store",
        }));
    const response = await transport(signed);
    await response.body?.cancel().catch(() => {});
    if (response.ok) {
      return {
        provider: "s3",
        configured: true,
        readable: true,
        latencyMs: Math.max(0, Date.now() - started),
        detailCode: "READABLE",
      };
    }
    return {
      provider: "s3",
      configured: true,
      readable: false,
      latencyMs: Math.max(0, Date.now() - started),
      detailCode:
        response.status === 401 || response.status === 403
          ? "ACCESS_DENIED"
          : "UNREACHABLE",
    };
  } catch {
    return {
      provider: "s3",
      configured: true,
      readable: false,
      latencyMs: Math.max(0, Date.now() - started),
      detailCode: "UNREACHABLE",
    };
  }
}

export async function getPlatformHealth(deps?: {
  dbProbe?: () => Promise<unknown>;
  storage?: StorageProbeDeps;
  uptimeSeconds?: number;
  now?: Date;
}): Promise<PlatformHealthReport> {
  const [database, storage] = await Promise.all([
    checkDatabaseHealth(deps?.dbProbe),
    checkStorageHealth(deps?.storage),
  ]);
  const serviceStatus: PlatformHealthReport["serviceStatus"] =
    database.status === "error"
      ? "error"
      : storage.readable
        ? "ok"
        : "degraded";
  return {
    serviceStatus,
    checkedAt: (deps?.now ?? new Date()).toISOString(),
    uptimeSeconds: Math.max(
      0,
      Math.floor(deps?.uptimeSeconds ?? process.uptime()),
    ),
    database,
    storage,
  };
}

export function formatUptime(seconds: number, en: boolean): string {
  const safe = Math.max(0, Math.floor(seconds));
  const days = Math.floor(safe / 86400);
  const hours = Math.floor((safe % 86400) / 3600);
  const minutes = Math.floor((safe % 3600) / 60);
  const secs = safe % 60;
  if (en) {
    return [
      days ? `${days}d` : "",
      hours ? `${hours}h` : "",
      minutes ? `${minutes}m` : "",
      `${secs}s`,
    ]
      .filter(Boolean)
      .join(" ");
  }
  return [
    days ? `${days} 天` : "",
    hours ? `${hours} 小時` : "",
    minutes ? `${minutes} 分` : "",
    `${secs} 秒`,
  ]
    .filter(Boolean)
    .join(" ");
}
