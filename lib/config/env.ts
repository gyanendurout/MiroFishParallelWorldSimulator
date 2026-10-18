import { z } from "zod";

/**
 * Typed, validated server environment (DESIGN.md sections 2.6, 3, 9, 11).
 *
 * Every variable has a zero-setup default, so a fresh clone runs `pnpm dev` with an embedded PGlite
 * database, the inline job driver and the mock AI provider. `.env.example` documents each variable.
 *
 * Build-time safety: nothing is parsed at import time. `getEnv()` parses `process.env` on first call
 * and caches the result; it performs no I/O and only throws for values that are actually invalid.
 */

export const DATABASE_DRIVERS = ["postgres", "pglite"] as const;
export const JOB_DRIVERS = ["inngest", "inline"] as const;
export const AI_PROVIDERS = ["anthropic", "openai", "openrouter", "mock"] as const;

export type DatabaseDriver = (typeof DATABASE_DRIVERS)[number];
export type JobDriver = (typeof JOB_DRIVERS)[number];
export type AiProvider = (typeof AI_PROVIDERS)[number];

export const DEFAULT_PGLITE_DIR = "./.data/pglite";
export const DEFAULT_MODELS = {
  agent: "claude-haiku-5-5",
  analyst: "claude-sonnet-5-5",
  writer: "claude-sonnet-5-5",
} as const;

/** Real providers in inference priority order, with the key each one needs. */
const PROVIDER_KEYS = [
  ["anthropic", "ANTHROPIC_API_KEY"],
  ["openai", "OPENAI_API_KEY"],
  ["openrouter", "OPENROUTER_API_KEY"],
] as const;

const postgresUrl = z
  .string()
  .regex(/^postgres(ql)?:\/\//, "must be a postgres:// or postgresql:// connection string");
const positiveInt = z.coerce.number().int().positive();
const positiveNumber = z.coerce.number().positive();
const nonEmpty = z.string().min(1);

const RawEnvSchema = z.object({
  DATABASE_DRIVER: z.enum(DATABASE_DRIVERS).optional(),
  DATABASE_URL: postgresUrl.optional(),
  DIRECT_URL: postgresUrl.optional(),
  PGLITE_DIR: nonEmpty.default(DEFAULT_PGLITE_DIR),
  JOB_DRIVER: z.enum(JOB_DRIVERS).default("inline"),
  AI_PROVIDER: z.enum(AI_PROVIDERS).optional(),
  ANTHROPIC_API_KEY: nonEmpty.optional(),
  OPENAI_API_KEY: nonEmpty.optional(),
  OPENROUTER_API_KEY: nonEmpty.optional(),
  MODEL_AGENT: nonEmpty.default(DEFAULT_MODELS.agent),
  MODEL_ANALYST: nonEmpty.default(DEFAULT_MODELS.analyst),
  MODEL_WRITER: nonEmpty.default(DEFAULT_MODELS.writer),
  AI_CONCURRENCY: positiveInt.default(12),
  MAX_RUN_COST_USD: positiveNumber.default(10),
  MAX_CONCURRENT_RUNS: positiveInt.default(2),
  MAX_AGENTS: positiveInt.default(300),
  MAX_ROUNDS: positiveInt.default(30),
  MAX_REPLICAS: positiveInt.default(7),
  ACCESS_CODE: nonEmpty.optional(),
  LOG_PROMPTS: z.stringbool().default(false),
  INNGEST_EVENT_KEY: nonEmpty.optional(),
  INNGEST_SIGNING_KEY: nonEmpty.optional(),
});

type RawEnv = z.output<typeof RawEnvSchema>;
type EnvKey = keyof RawEnv;

/** `DATABASE_URL` is guaranteed whenever the postgres driver is selected. */
type DatabaseEnv =
  | { DATABASE_DRIVER: "pglite"; DATABASE_URL?: string }
  | { DATABASE_DRIVER: "postgres"; DATABASE_URL: string };

export type Env = Readonly<
  Omit<RawEnv, "DATABASE_DRIVER" | "DATABASE_URL" | "AI_PROVIDER"> & {
    AI_PROVIDER: AiProvider;
  } & DatabaseEnv
>;

export type EnvSource = Readonly<Record<string, string | undefined>>;

export class EnvValidationError extends Error {
  readonly problems: readonly string[];

  constructor(problems: readonly string[]) {
    const list = problems.map((problem) => `  - ${problem}`).join("\n");
    super(
      `Invalid environment configuration:\n${list}\nSee .env.example for every variable and its default.`,
    );
    this.name = "EnvValidationError";
    this.problems = problems;
  }
}

const ENV_KEYS = Object.keys(RawEnvSchema.shape) as EnvKey[];

/** Picks only known keys and treats empty or whitespace-only values as unset. */
function cleanSource(source: EnvSource): Partial<Record<EnvKey, string>> {
  const entries = ENV_KEYS.flatMap((key) => {
    const value = source[key]?.trim();
    return value ? [[key, value] as const] : [];
  });
  return Object.fromEntries(entries);
}

function inferAiProvider(raw: RawEnv): AiProvider {
  if (raw.AI_PROVIDER) return raw.AI_PROVIDER;
  const withKey = PROVIDER_KEYS.find(([, key]) => raw[key] !== undefined);
  return withKey ? withKey[0] : "mock";
}

function crossFieldProblems(raw: RawEnv, driver: DatabaseDriver, provider: AiProvider): string[] {
  const problems: string[] = [];
  if (driver === "postgres" && !raw.DATABASE_URL) {
    problems.push("DATABASE_URL: required when DATABASE_DRIVER=postgres");
  }
  const providerKey = PROVIDER_KEYS.find(([name]) => name === provider)?.[1];
  if (providerKey && !raw[providerKey]) {
    problems.push(`${providerKey}: required when AI_PROVIDER=${provider}`);
  }
  return problems;
}

/** Pure parser: validates `source`, applies defaults and derived defaults, returns a frozen object. */
export function parseEnv(source: EnvSource): Env {
  const parsed = RawEnvSchema.safeParse(cleanSource(source));
  if (!parsed.success) {
    // Zod issue messages describe the expected shape; they never include the rejected value.
    throw new EnvValidationError(
      parsed.error.issues.map((issue) => `${issue.path.join(".")}: ${issue.message}`),
    );
  }

  const raw = parsed.data;
  const driver: DatabaseDriver = raw.DATABASE_DRIVER ?? (raw.DATABASE_URL ? "postgres" : "pglite");
  const provider = inferAiProvider(raw);
  const problems = crossFieldProblems(raw, driver, provider);
  if (problems.length > 0) throw new EnvValidationError(problems);

  return Object.freeze({ ...raw, DATABASE_DRIVER: driver, AI_PROVIDER: provider }) as Env;
}

let cachedEnv: Env | undefined;

/** Parses `process.env` once per process (safe during `next build`: no I/O, no import-time work). */
export function getEnv(): Env {
  cachedEnv ??= parseEnv(process.env);
  return cachedEnv;
}

/** Forgets the cached environment (tests, or after changing `process.env` in scripts). */
export function clearEnvCache(): void {
  cachedEnv = undefined;
}

/** Lazy, read-only view of `getEnv()`: importing this module never parses or throws. */
export const env: Env = new Proxy({} as Env, {
  get: (_target, key) => Reflect.get(getEnv(), key),
  has: (_target, key) => Reflect.has(getEnv(), key),
  ownKeys: () => Reflect.ownKeys(getEnv()),
  getOwnPropertyDescriptor: (_target, key) => {
    const descriptor = Reflect.getOwnPropertyDescriptor(getEnv(), key);
    return descriptor ? { ...descriptor, configurable: true } : undefined;
  },
  set: () => false,
  defineProperty: () => false,
  deleteProperty: () => false,
});
