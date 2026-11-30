import { randomBytes } from "node:crypto";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
export function secret(key: string) {
  const configured = process.env[key];
  if (configured) return configured;
  if (
    process.env.NODE_ENV === "production" &&
    process.env.NEXT_PUBLIC_DEMO_MODE !== "true"
  )
    throw new Error("Missing " + key);
  const dir = path.resolve(".local");
  mkdirSync(dir, { recursive: true });
  const file = path.join(dir, key);
  try {
    writeFileSync(file, randomBytes(32).toString("hex"), {
      flag: "wx",
      mode: 0o600,
    });
  } catch (e) {
    if ((e as NodeJS.ErrnoException).code !== "EEXIST") throw e;
  }
  return readFileSync(file, "utf8");
}
