/**
 * Test environment, applied before every test file (vitest.config.mts `setupFiles`). Every variable
 * lib/config reads is blanked or pinned, so the developer's shell (a DATABASE_URL, a provider key, a
 * limit) never leaks into tests; empty strings count as unset in lib/config/env.ts. Tests that need a
 * value stub it with vi.stubEnv, and vi.unstubAllEnvs restores these values.
 * lib/config/env.test.ts checks that every parsed variable is covered here.
 */
import { ENV_TUNABLES } from "@/lib/config/limits";

const BLANKED_KEYS = [
  ...Object.keys(ENV_TUNABLES),
  ...["DATABASE_URL", "DIRECT_URL"],
  ...["INNGEST_EVENT_KEY", "INNGEST_SIGNING_KEY", "INNGEST_DEV"],
  ...["ANTHROPIC_API_KEY", "OPENAI_API_KEY", "OPENROUTER_API_KEY"],
  ...["AI_MODEL_AGENT", "AI_MODEL_ANALYST", "AI_MODEL_WRITER", "AI_MODEL_PRICES_JSON"],
  ...["LOG_PROMPTS", "USE_FIXTURES", "ACCESS_CODE", "VERCEL", "VERCEL_ENV", "VERCEL_GIT_COMMIT_SHA"],
  ...["NEXT_PUBLIC_APP_NAME", "ENABLE_DEV_UI"],
];

/** Zero-setup drivers, plus a fixed log level and mode whatever the shell says. */
const PINNED = {
  DATABASE_DRIVER: "pglite",
  PGLITE_DIR: "memory://",
  JOB_DRIVER: "inline",
  AI_PROVIDER: "mock",
  LOG_LEVEL: "info",
  NODE_ENV: "test",
} as const;

export const TEST_ENV: Readonly<Record<string, string>> = Object.freeze({
  ...Object.fromEntries(BLANKED_KEYS.map((key) => [key, ""])),
  ...PINNED,
});

Object.assign(process.env, TEST_ENV);
