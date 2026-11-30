import {
  randomBytes,
  createCipheriv,
  createDecipheriv,
  createHash,
} from "node:crypto";
import { secret } from "../secrets";
const key = () =>
  createHash("sha256").update(secret("FIELD_ENCRYPTION_KEY")).digest();
export function seal(value: unknown) {
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", key(), iv);
  const cipherText = Buffer.concat([
    cipher.update(JSON.stringify(value), "utf8"),
    cipher.final(),
  ]);
  return [iv, cipher.getAuthTag(), cipherText]
    .map((b) => b.toString("base64url"))
    .join(".");
}
export function open<T>(value: string): T {
  if (value === "{}") return {} as T;
  const [iv, tag, body] = value
    .split(".")
    .map((p) => Buffer.from(p, "base64url"));
  const cipher = createDecipheriv("aes-256-gcm", key(), iv);
  cipher.setAuthTag(tag);
  return JSON.parse(
    Buffer.concat([cipher.update(body), cipher.final()]).toString("utf8"),
  );
}
