import { defineConfig } from "@playwright/test";
import { tmpdir } from "node:os";
import path from "node:path";
import { randomUUID } from "node:crypto";
process.env.PAWMATCH_E2E_PROMO_MANIFEST ??= path.join(
  tmpdir(),
  "pawmatch-promo-" + randomUUID() + ".json",
);
const url = "http://127.0.0.1:" + (process.env.E2E_PORT || "3107");
export default defineConfig({
  testDir: "tests/e2e",
  workers: 1,
  timeout: 120000,
  expect: { timeout: 15000 },
  use: { baseURL: process.env.E2E_BASE_URL || url, trace: "retain-on-failure" },
  webServer: process.env.E2E_BASE_URL
    ? undefined
    : {
        command: "node scripts/e2e-server.mjs",
        url: url + "/api/health",
        reuseExistingServer: false,
        timeout: 180000,
      },
});
