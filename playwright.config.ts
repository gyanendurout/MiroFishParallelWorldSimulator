import { defineConfig, devices } from "@playwright/test";

import { DEFAULT_APP_NAME } from "./lib/config/app";
import { E2E_ACCESS_CODE } from "./tests/e2e/support/access-code";

const DEFAULT_PORT = 3100;
const isCI = Boolean(process.env.CI);

/** E2E_PORT lets two checkouts run e2e side by side (default 3100, TESTING.md section 4.3). */
function e2ePort(): number {
  const raw = process.env.E2E_PORT?.trim();
  if (!raw) return DEFAULT_PORT;
  const port = Number(raw);
  if (!Number.isInteger(port) || port < 1 || port > 65_535) {
    throw new Error(`E2E_PORT must be a TCP port number, got "${raw}"`);
  }
  return port;
}

const PORT = e2ePort();
const BASE_URL = `http://localhost:${PORT}`;
/** A second server with `ACCESS_CODE` set serves tests/e2e/access.spec.ts; it runs `next start`, so it needs a build. */
const ACCESS_PORT = PORT + 1;
const ACCESS_URL = `http://localhost:${ACCESS_PORT}`;
const withAccessServer = isCI || Boolean(process.env.E2E_ACCESS);
process.env.E2E_ACCESS_URL = withAccessServer ? ACCESS_URL : "";

const MOCK_ENV = {
  AI_PROVIDER: "mock",
  JOB_DRIVER: "inline",
  DATABASE_DRIVER: "pglite",
  // Pinned so .env.local or the shell cannot make the server and the specs disagree.
  NEXT_PUBLIC_APP_NAME: DEFAULT_APP_NAME,
} as const;

/**
 * E2E in zero-setup mode: mock AI provider, inline jobs and PGlite. The database defaults to memory://, a fresh
 * one per server process, so it never shares a PGlite directory with a dev server; set PGLITE_DIR to keep one on
 * disk. Locally the specs run against `next dev` and an already-running server on the port is reused as-is (that
 * is how visual checks run against a fixture server); the health spec fails loudly if that server is not in
 * mock/inline/pglite mode. In CI they run against `next start` on the build artefact (run `pnpm build` first).
 * `outputDir` sits below test-results/ so test-results/screens/ survives Playwright's per-run clean-up
 * (phase 4 plan PD-15).
 */
export default defineConfig({
  testDir: "tests/e2e",
  testMatch: "**/*.spec.ts",
  outputDir: "test-results/artifacts",
  fullyParallel: false,
  forbidOnly: isCI,
  retries: isCI ? 2 : 0,
  workers: isCI ? 1 : undefined,
  reporter: isCI
    ? [["github"], ["html", { open: "never" }]]
    : [["list"], ["html", { open: "never" }]],
  use: {
    baseURL: BASE_URL,
    trace: "on-first-retry",
    screenshot: "only-on-failure",
    contextOptions: { reducedMotion: "reduce" },
  },
  expect: { toHaveScreenshot: { maxDiffPixelRatio: 0.01, animations: "disabled" } },
  projects: [{ name: "chromium", use: { ...devices["Desktop Chrome"] } }],
  webServer: [
    {
      command: isCI ? `pnpm start --port ${PORT}` : `pnpm dev --port ${PORT}`,
      url: `${BASE_URL}/api/health`,
      reuseExistingServer: !isCI,
      timeout: 180_000,
      env: {
        ...MOCK_ENV,
        PGLITE_DIR: process.env.PGLITE_DIR?.trim() || "memory://",
        // The /dev/ui gallery specs run against `next start` in CI too (lib/config/app.ts).
        ENABLE_DEV_UI: "1",
      },
    },
    ...(withAccessServer
      ? [
          {
            // /api/health is outside the gate, so the readiness probe needs no cookie.
            command: `pnpm start --port ${ACCESS_PORT}`,
            url: `${ACCESS_URL}/api/health`,
            reuseExistingServer: !isCI,
            timeout: 180_000,
            env: { ...MOCK_ENV, PGLITE_DIR: "memory://", ACCESS_CODE: E2E_ACCESS_CODE },
          },
        ]
      : []),
  ],
});
