import { execFileSync } from "node:child_process";
import { existsSync, copyFileSync, closeSync, openSync } from "node:fs";
import { resolve } from "node:path";

if (process.env.NODE_ENV === "production")
  throw new Error("Production reset is disabled");
if (!existsSync(".env") && existsSync(".env.example"))
  copyFileSync(".env.example", ".env");
process.loadEnvFile(".env");
if (!/^file:(\.\/)?[a-zA-Z0-9_-]+\.db$/.test(process.env.DATABASE_URL ?? ""))
  throw new Error("Reset only accepts a named local SQLite demo database.");
const dbPath = resolve("prisma", process.env.DATABASE_URL!.slice(5));
if (!existsSync(dbPath)) closeSync(openSync(dbPath, "wx"));
function run(script: string, args: string[]) {
  execFileSync(process.execPath, [resolve(script), ...args], {
    stdio: "inherit",
    env: process.env,
  });
}
run("node_modules/prisma/build/index.js", [
  "migrate",
  "reset",
  "--force",
  "--skip-seed",
  "--skip-generate",
]);
run("node_modules/tsx/dist/cli.mjs", ["prisma/seed.ts"]);
run("node_modules/tsx/dist/cli.mjs", ["scripts/similarity.ts"]);
run("node_modules/tsx/dist/cli.mjs", ["scripts/rebuild-profiles.ts"]);
