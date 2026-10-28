import { z } from "zod";

import {
  DEFAULT_LOG_LEVEL,
  DEFAULT_MODELS,
  DEFAULT_PGLITE_DIR,
  ENV_TUNABLES,
  type EnvTunableKey,
  type NumericTunable,
} from "./limits";

/**
 * Typed, validated server environment (DESIGN.md sections 2.6, 3, 9, 11; ARCHITECTURE.md section 9).
 *
 * Every variable has a zero-setup default, so a fresh clone runs `pnpm dev` with an embedded PGlite
 * database, the inline job driver and the mock AI provider. Defaults and ranges come from
 * `lib/config/limits.ts`; `.env.example` documents each variable.
 *
 * Build-time safety: nothing is parsed at import time. `getEnv()` parses `process.env` on first call
 * and caches the result; it performs no I/O and only throws for values that are actually invalid.
 */

export const DATABASE_DRIVERS = ["postgres", "pglite"] as const;
export const JOB_DRIVERS = ["inngest", "inline"] as const;
export const AI_PROVIDERS = ["anthropic", "openai", "openrouter", "mock"] as const;
export const LOG_LEVELS = ["debug", "info", "warn", "error"] as const;

export type DatabaseDriver = (typeof DATABASE_DRIVERS)[number];
export type JobDriver = (typeof JOB_DRIVERS)[number];
export type AiProvider = (typeof AI_PROVIDERS)[number];
export type LogLevel = (typeof LOG_LEVELS)[number];

/** Real providers in inference priority order, with the key each one needs. */
const PROVIDER_KEYS = [
  ["anthropic", "ANTHROPIC_API_KEY"],
  ["openai", "OPENAI_API_KEY"],
  ["openrouter", "OPENROUTER_API_KEY"],
] as const;

const postgresUrl = z
  .string()
  .regex(/^postgres(ql)?:\/\//, "must be a postgres:// or postgresql:// connection string");
const nonEmpty = z.string().min(1);
/** Case-insensitive ("INFO", "Warn"), otherwise strict. */
const LogLevelSchema = z.string().trim().toLowerCase().pipe(z.enum(LOG_LEVELS));

/** A number inside the tunable's range, or its default when unset. */
function tunable(spec: NumericTunable) {
  const number = spec.integer ? z.coerce.number().int() : z.coerce.number();
  const atLeastMin = number.min(spec.min);
  return (spec.max === undefined ? atLeastMin : atLeastMin.max(spec.max)).default(spec.default);
}

/** One field per ENV_TUNABLES entry, so adding a tunable there is enough to parse it here. */
const TUNABLE_FIELDS = Object.fromEntries(
  Object.entries(ENV_TUNABLES).map(([key, spec]) => [key, tunable(spec)]),
) as Record<EnvTunableKey, ReturnType<typeof tunable>>;

const usdPerMillionTokens = z.number().nonnegative();
/** Prices of one model in USD per million tokens (ENGINE.md section 16.2). */
const ModelPriceSchema = z
  .object({
    input: usdPerMillionTokens,
    output: usdPerMillionTokens,
    cacheRead: usdPerMillionTokens,
  })
  .readonly();
export type ModelPrice = z.output<typeof ModelPriceSchema>;

/** AI_MODEL_PRICES_JSON: JSON text of `{ "<model id>": ModelPrice }`, exposed parsed and frozen. */
const modelPricesJson = z
  .string()
  .transform((text, ctx): unknown => {
    try {
      return JSON.parse(text) as unknown;
    } catch {
      // Becomes an EnvValidationError naming the variable; the text itself is never echoed.
      ctx.issues.push({ code: "custom", message: "must be valid JSON", input: text });
      return z.NEVER;
    }
  })
  .pipe(z.record(nonEmpty, ModelPriceSchema).readonly());

const RawEnvSchema = z.object({
  DATABASE_DRIVER: z.enum(DATABASE_DRIVERS).optional(),
  DATABASE_URL: postgresUrl.optional(),
  DIRECT_URL: postgresUrl.optional(),
  PGLITE_DIR: nonEmpty.default(DEFAULT_PGLITE_DIR),
  JOB_DRIVER: z.enum(JOB_DRIVERS).default("inline"),
  INNGEST_EVENT_KEY: nonEmpty.optional(),
  INNGEST_SIGNING_KEY: nonEmpty.optional(),
  /** Read by the Inngest SDK; /api/health reports Dev Server ("dev") versus Cloud mode. */
  INNGEST_DEV: nonEmpty.optional(),
  AI_PROVIDER: z.enum(AI_PROVIDERS).optional(),
  ANTHROPIC_API_KEY: nonEmpty.optional(),
  OPENAI_API_KEY: nonEmpty.optional(),
  OPENROUTER_API_KEY: nonEmpty.optional(),
  AI_MODEL_AGENT: nonEmpty.default(DEFAULT_MODELS.agent),
  AI_MODEL_ANALYST: nonEmpty.default(DEFAULT_MODELS.analyst),
  AI_MODEL_WRITER: nonEmpty.default(DEFAULT_MODELS.writer),
  AI_MODEL_PRICES_JSON: modelPricesJson.optional(),
  ...TUNABLE_FIELDS,
  LOG_LEVEL: LogLevelSchema.default(DEFAULT_LOG_LEVEL),
  LOG_PROMPTS: z.stringbool().default(false),
  /** Temporary UI-lane flag (CONVENTIONS §13): pages serve fx-* fixtures. Remove in T4.7.5. */
  USE_FIXTURES: z.stringbool().default(false),
  ACCESS_CODE: z.string().min(12, "must be at least 12 characters").optional(),
  /** Platform value set by Vercel builds; /api/health reports it as `app.commit`. */
  VERCEL_GIT_COMMIT_SHA: nonEmpty.optional(),
});

type RawEnv = z.output<typeof RawEnvSchema>;
export type EnvKey = keyof RawEnv;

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

/** Every variable the schema parses, in schema order (docs and test-isolation guards use it). */
export const ENV_KEYS: readonly EnvKey[] = Object.freeze(
  Object.keys(RawEnvSchema.shape) as EnvKey[],
);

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

/** The postgres driver needs DATABASE_URL; a real provider needs its API key. */
function requiredValueProblems(
  raw: RawEnv,
  driver: DatabaseDriver,
  provider: AiProvider,
): string[] {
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

/** Vercel production and preview deployments: the platform sets VERCEL and runs NODE_ENV=production. */
function isVercelDeployment(source: EnvSource): boolean {
  return Boolean(source.VERCEL?.trim()) && source.NODE_ENV === "production";
}

/** ARCHITECTURE.md section 9.4: no durable disk for PGlite; inline jobs only without model spend. */
function vercelProblems(raw: RawEnv, driver: DatabaseDriver, provider: AiProvider): string[] {
  const problems: string[] = [];
  if (driver === "pglite") {
    problems.push(
      "DATABASE_DRIVER: pglite cannot run on Vercel (no durable disk); set DATABASE_URL to the Supabase transaction pooler",
    );
  }
  if (raw.JOB_DRIVER === "inline" && provider !== "mock") {
    problems.push(
      "JOB_DRIVER: inline on Vercel requires AI_PROVIDER=mock; use JOB_DRIVER=inngest with a live provider",
    );
  }
  if (raw.JOB_DRIVER === "inngest") {
    for (const name of ["INNGEST_EVENT_KEY", "INNGEST_SIGNING_KEY"] as const) {
      if (!raw[name]) problems.push(`${name}: required with JOB_DRIVER=inngest on Vercel`);
    }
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
  const problems = [
    ...requiredValueProblems(raw, driver, provider),
    ...(isVercelDeployment(source) ? vercelProblems(raw, driver, provider) : []),
  ];
  if (problems.length > 0) throw new EnvValidationError(problems);

  return Object.freeze({ ...raw, DATABASE_DRIVER: driver, AI_PROVIDER: provider }) as Env;
}

/**
 * LOG_LEVEL on its own, for the logger. It never throws, so an invalid environment can still be
 * logged: unset or invalid values mean the default, and getEnv() reports the invalid value itself.
 */
export function readLogLevel(source: EnvSource = process.env): LogLevel {
  const parsed = LogLevelSchema.safeParse(source.LOG_LEVEL);
  return parsed.success ? parsed.data : DEFAULT_LOG_LEVEL;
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
