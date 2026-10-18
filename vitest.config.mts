import { fileURLToPath } from "node:url";

import { configDefaults, defineConfig } from "vitest/config";

import { ENV_TUNABLES } from "./lib/config/limits";

/**
 * Every variable lib/config reads, blanked so the developer's shell never leaks into tests (empty
 * strings count as unset in lib/config/env.ts). Tests that need a value stub it with vi.stubEnv.
 */
const BLANKED_ENV = Object.fromEntries(
  [
    ...Object.keys(ENV_TUNABLES),
    ...["DATABASE_URL", "DIRECT_URL"],
    ...["INNGEST_EVENT_KEY", "INNGEST_SIGNING_KEY", "INNGEST_DEV"],
    ...["ANTHROPIC_API_KEY", "OPENAI_API_KEY", "OPENROUTER_API_KEY"],
    ...["AI_MODEL_AGENT", "AI_MODEL_ANALYST", "AI_MODEL_WRITER", "AI_MODEL_PRICES_JSON"],
    ...["LOG_PROMPTS", "ACCESS_CODE", "VERCEL", "VERCEL_ENV", "NEXT_PUBLIC_APP_NAME"],
  ].map((key) => [key, ""]),
);

export default defineConfig({
  resolve: {
    alias: { "@": fileURLToPath(new URL("./", import.meta.url)) },
  },
  test: {
    environment: "node",
    // Unit tests are colocated (lib/**/*.test.ts); integration tests share fixtures under tests/.
    include: ["lib/**/*.test.ts", "tests/integration/**/*.test.ts"],
    exclude: [...configDefaults.exclude, "tests/e2e/**", ".next/**", ".data/**"],
    // Tests never inherit the developer's shell: a DATABASE_URL, provider key or limit there must not
    // switch tests to a real database, a paid provider or other defaults.
    env: {
      ...BLANKED_ENV,
      DATABASE_DRIVER: "pglite",
      PGLITE_DIR: "memory://",
      JOB_DRIVER: "inline",
      AI_PROVIDER: "mock",
      LOG_LEVEL: "info",
      NODE_ENV: "test",
    },
    // Each PGlite database boots a WASM Postgres; several boot in parallel across test files, so give
    // cold starts on loaded machines generous headroom (a single file-backed test takes about 3 s alone).
    testTimeout: 120_000,
    hookTimeout: 120_000,
    coverage: {
      provider: "v8",
      include: ["lib/**/*.ts"],
      exclude: ["lib/**/*.test.ts", "lib/db/migrations/**"],
      reporter: ["text", "html", "lcov"],
      // TODO(coverage): enforce the 80% target on lib/** (DESIGN.md section 10) once the engine lands.
      // thresholds: { lines: 80, functions: 80, branches: 80, statements: 80 },
    },
  },
});
