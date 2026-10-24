import { fileURLToPath } from "node:url";

import { configDefaults, defineConfig } from "vitest/config";

export default defineConfig({
  resolve: {
    // `server-only` throws outside a React Server Components build; tests import server modules directly.
    alias: {
      "@": fileURLToPath(new URL("./", import.meta.url)),
      "server-only": fileURLToPath(new URL("./tests/stubs/server-only.ts", import.meta.url)),
    },
  },
  test: {
    environment: "node",
    // Unit tests are colocated (lib/**/*.test.ts); integration tests share fixtures under tests/.
    // Component and hook tests opt into happy-dom per file with a `// @vitest-environment happy-dom`
    // docblock, so pure tests keep the fast node environment (phase 4 plan PD-18).
    include: [
      "lib/**/*.test.ts",
      "components/**/*.test.{ts,tsx}",
      "features/**/*.test.{ts,tsx}",
      "scripts/**/*.test.ts",
      "tests/integration/**/*.test.ts",
    ],
    exclude: [...configDefaults.exclude, "tests/e2e/**", ".next/**", ".data/**"],
    // Tests never inherit the developer's shell: tests/setup/env.ts blanks or pins every variable that
    // lib/config reads before each test file (a DATABASE_URL, provider key or limit cannot leak in).
    setupFiles: ["tests/setup/env.ts"],
    // Each PGlite database boots a WASM Postgres; several boot in parallel across test files, so give
    // cold starts on loaded machines generous headroom (a single file-backed test takes about 3 s alone).
    testTimeout: 120_000,
    hookTimeout: 120_000,
    coverage: {
      provider: "v8",
      include: ["lib/**/*.ts"],
      exclude: ["lib/**/*.test.ts", "lib/db/migrations/**", "lib/**/types.ts"],
      reporter: ["text", "html", "lcov"],
      // TESTING.md section 11: 80% on lib/**, enforced from the Phase 1 exit (plan decision).
      thresholds: { lines: 80, functions: 80, branches: 80, statements: 80 },
    },
  },
});
