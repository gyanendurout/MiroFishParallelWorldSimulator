import { defineConfig, globalIgnores } from "eslint/config";
import nextVitals from "eslint-config-next/core-web-vitals";
import nextTs from "eslint-config-next/typescript";
import boundaries from "eslint-plugin-boundaries";

/** Architectural layers (DESIGN.md sections 2.3 and 2.5), matched from the repository root. */
const LAYERS = [
  { type: "app", pattern: "app" },
  { type: "feature", pattern: "features/*", capture: ["feature"] },
  { type: "ui-primitive", pattern: "components/ui" },
  { type: "component", pattern: "components/*" },
  { type: "engine", pattern: "lib/engine" },
  { type: "jobs", pattern: "lib/jobs" },
  { type: "ai", pattern: "lib/ai" },
  { type: "db", pattern: "lib/db" },
  { type: "ingest", pattern: "lib/ingest" },
  { type: "config", pattern: "lib/config" },
  { type: "templates", pattern: "lib/templates" },
  { type: "utils", pattern: "lib/utils" },
].map((layer) => ({ ...layer, partialMatch: false }));

/** `no-restricted-imports` patterns use .gitignore syntax; `x/*` also covers deeper paths. */
const restrict = (group, message) => ["error", { patterns: [{ group, message }] }];

/** CONVENTIONS.md section 13. A later `no-restricted-properties` entry replaces earlier options, so blocks that add properties repeat it. */
const PROCESS_ENV_RESTRICTION = {
  object: "process",
  property: "env",
  message:
    "Read configuration through lib/config (getEnv, env or runtime.ts); CONVENTIONS.md section 13.",
};

const eslintConfig = defineConfig([
  ...nextVitals,
  ...nextTs,
  {
    files: ["**/*.{ts,tsx,mts}"],
    plugins: { boundaries },
    settings: { "boundaries/elements": LAYERS },
    rules: {
      // TODO(boundaries): replace `default: "allow"` with the DESIGN.md 2.3 matrix (app -> features,
      // components, lib; features -> components, lib, never each other; components -> never features;
      // engine -> db and pure lib only; ai -> no db) once those layers contain code.
      "boundaries/dependencies": ["error", { default: "allow", policies: [] }],
    },
  },
  // CONVENTIONS.md sections 12 and 13: log through lib/utils/logger; read configuration through lib/config.
  {
    files: ["**/*.{js,mjs,cjs,ts,tsx,mts}"],
    rules: {
      "no-console": "error",
      "no-restricted-properties": ["error", PROCESS_ENV_RESTRICTION],
    },
  },
  { files: ["lib/utils/logger.ts", "scripts/**"], rules: { "no-console": "off" } },
  {
    // Test setup files pin the test environment: tests/setup/env.ts (every test file) and the
    // integration setup of TESTING.md section 4.2.
    files: [
      "lib/config/**",
      "scripts/**",
      "*.config.{js,mjs,cjs,ts,mts}",
      "tests/setup/**",
      "tests/integration/setup.ts",
    ],
    rules: { "no-restricted-properties": "off" },
  },
  // Enforced now (DESIGN.md 2.3): routes reach the engine only through its facade.
  {
    files: ["app/**/*.{ts,tsx}"],
    rules: {
      "no-restricted-imports": restrict(
        ["@/lib/engine/*", "**/lib/engine/*"],
        "Import the engine only through its facade `@/lib/engine` (DESIGN.md 2.3).",
      ),
    },
  },
  {
    files: ["lib/engine/**/*.ts"],
    rules: {
      "no-restricted-imports": restrict(
        ["next", "next/*", "inngest", "inngest/*", "@/lib/jobs", "@/lib/jobs/*"],
        "lib/engine is pure domain logic: no Next.js, Inngest or job-driver imports (DESIGN.md 2.3).",
      ),
    },
  },
  // ENGINE §1.3 rule 1: no wall clock or Math.random in the engine and the mock generators.
  {
    files: ["lib/engine/**/*.ts", "lib/ai/mock/**/*.ts"],
    ignores: ["**/*.test.ts"],
    rules: {
      "no-restricted-properties": [
        "error",
        PROCESS_ENV_RESTRICTION,
        {
          object: "Math",
          property: "random",
          message: "Use createRng from lib/engine/random (ENGINE §1.3).",
        },
        { object: "Date", property: "now", message: "Use ctx.clock.now() (ENGINE §1.3)." },
      ],
      "no-restricted-syntax": [
        "error",
        {
          selector: "NewExpression[callee.name='Date'][arguments.length=0]",
          message: "Use ctx.clock.now() (ENGINE §1.3).",
        },
      ],
    },
  },
  {
    files: ["lib/ai/**/*.ts"],
    rules: {
      "no-restricted-imports": restrict(
        ["@/lib/db", "@/lib/db/*", "**/lib/db/*"],
        "lib/ai has no database access; log llm_calls through an injected callback (DESIGN.md 2.3).",
      ),
    },
  },
  {
    files: ["components/**/*.{ts,tsx}"],
    rules: {
      "no-restricted-imports": restrict(
        ["@/features", "@/features/*", "**/features/*"],
        "components/ never imports features/ (docs/UI_DESIGN_SYSTEM.md 10.1).",
      ),
    },
  },
  globalIgnores([
    ".claude/**",
    // Defaults of eslint-config-next:
    ".next/**",
    "out/**",
    "build/**",
    "next-env.d.ts",
    // Generated or local-only output:
    "coverage/**",
    "playwright-report/**",
    "test-results/**",
    "blob-report/**",
    ".data/**",
    "lib/db/migrations/**",
  ]),
]);

export default eslintConfig;
