import { execFileSync, spawn } from "node:child_process";
import { randomBytes } from "node:crypto";
import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
const dir = mkdtempSync(path.join(tmpdir(), "pawmatch-e2e-"));
writeFileSync(path.join(dir, "test.db"), "");
const env = {
  ...process.env,
  DATABASE_URL: "file:" + path.join(dir, "test.db").replaceAll("\\", "/"),
  NEXT_DIST_DIR: ".next-e2e-" + (process.env.E2E_PORT || "3107"),
  NEXT_PUBLIC_DEMO_MODE: "true",
  NODE_ENV: "development",
  FIELD_ENCRYPTION_KEY:
    process.env.FIELD_ENCRYPTION_KEY || randomBytes(32).toString("hex"),
};
function run(file, args, extraEnv) {
  execFileSync(process.execPath, [file, ...args], {
    env: extraEnv ? { ...env, ...extraEnv } : env,
    stdio: "inherit",
  });
}
run("node_modules/prisma/build/index.js", ["migrate", "deploy"]);
run("node_modules/tsx/dist/cli.mjs", ["prisma/seed.ts"]);
run("node_modules/tsx/dist/cli.mjs", ["scripts/e2e-photo-reminder.ts"]);
run("node_modules/tsx/dist/cli.mjs", ["scripts/e2e-isolation.ts"], {
  PAWMATCH_E2E_ISOLATION: "1",
});
const child = spawn(
  process.execPath,
  [
    "node_modules/next/dist/bin/next",
    "dev",
    "--webpack",
    "-p",
    process.env.E2E_PORT || "3107",
    "-H",
    "127.0.0.1",
  ],
  { env, stdio: "inherit" },
);
process.on("SIGTERM", () => child.kill());
child.on("exit", (code) => process.exit(code || 0));
