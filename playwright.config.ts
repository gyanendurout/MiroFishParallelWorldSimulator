import { defineConfig, devices } from "@playwright/test";

import { DEFAULT_APP_NAME } from "./lib/config/app";

const BASE_URL = "http://localhost:3000";
const isCI = Boolean(process.env.CI);

/**
 * E2E against `next dev` in zero-setup mode: mock AI provider, inline jobs and a PGlite directory of its
 * own (one process per PGlite directory, so it never shares ./.data/pglite with your dev server).
 * Locally an already-running server on :3000 is reused as-is; the health spec fails loudly if that
 * server is not in mock/inline/pglite mode, so a real provider is never exercised by accident.
 */
export default defineConfig({
  testDir: "tests/e2e",
  fullyParallel: true,
  forbidOnly: isCI,
  retries: isCI ? 2 : 0,
  workers: isCI ? 1 : undefined,
  reporter: isCI
    ? [["github"], ["html", { open: "never" }]]
    : [["list"], ["html", { open: "never" }]],
  use: {
    baseURL: BASE_URL,
    trace: "on-first-retry",
  },
  projects: [{ name: "chromium", use: { ...devices["Desktop Chrome"] } }],
  webServer: {
    command: "pnpm dev",
    url: `${BASE_URL}/api/health`,
    reuseExistingServer: !isCI,
    timeout: 180_000,
    env: {
      AI_PROVIDER: "mock",
      JOB_DRIVER: "inline",
      DATABASE_DRIVER: "pglite",
      PGLITE_DIR: "./.data/pglite-e2e",
      // Pinned so .env.local or the shell cannot make the server and the specs disagree.
      NEXT_PUBLIC_APP_NAME: DEFAULT_APP_NAME,
    },
  },
});
