import { fileURLToPath } from "node:url";

import { configDefaults, defineConfig } from "vitest/config";

export default defineConfig({
  resolve: {
    alias: { "@": fileURLToPath(new URL("./", import.meta.url)) },
  },
  test: {
    environment: "node",
    // Unit tests are colocated (lib/**/*.test.ts); integration tests share fixtures under tests/.
    include: ["lib/**/*.test.ts", "tests/integration/**/*.test.ts"],
    exclude: [...configDefaults.exclude, "tests/e2e/**", ".next/**", ".data/**"],
    // Tests never inherit the developer's shell: a DATABASE_URL or provider key there must not switch
    // tests to a real database or a paid provider. Empty strings count as unset (lib/config/env.ts).
    env: {
      DATABASE_DRIVER: "pglite",
      PGLITE_DIR: "memory://",
      DATABASE_URL: "",
      DIRECT_URL: "",
      JOB_DRIVER: "inline",
      AI_PROVIDER: "mock",
      NEXT_PUBLIC_APP_NAME: "",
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
