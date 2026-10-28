import { readFileSync } from "node:fs";
import path from "node:path";

import { afterEach, describe, expect, it, vi } from "vitest";

import { TEST_ENV } from "@/tests/setup/env";

import {
  ENV_KEYS,
  EnvValidationError,
  clearEnvCache,
  env,
  getEnv,
  parseEnv,
  readLogLevel,
} from "./env";
import { DEFAULT_MODELS, DEFAULT_PGLITE_DIR, ENV_TUNABLES } from "./limits";

type Source = Readonly<Record<string, string>>;

/** The EnvValidationError thrown for `source`, or null when it parses. */
function failure(source: Source): EnvValidationError | null {
  try {
    parseEnv(source);
    return null;
  } catch (error) {
    if (error instanceof EnvValidationError) return error;
    throw error;
  }
}

const POOLER_URL = "postgresql://postgres.ref:pw@aws-0-eu-west-1.pooler.supabase.com:6543/postgres";
const VERCEL_PRODUCTION = { VERCEL: "1", NODE_ENV: "production" } as const;

describe("parseEnv defaults", () => {
  it("resolves a zero-setup configuration from an empty environment", () => {
    // Arrange
    const source = {};

    // Act
    const result = parseEnv(source);

    // Assert
    expect(result).toMatchObject({
      DATABASE_DRIVER: "pglite",
      PGLITE_DIR: "./.data/pglite",
      JOB_DRIVER: "inline",
      AI_PROVIDER: "mock",
      AI_MODEL_AGENT: "claude-haiku-5-5",
      AI_MODEL_ANALYST: "claude-sonnet-5-5",
      AI_MODEL_WRITER: "claude-sonnet-5-5",
      LOG_LEVEL: "info",
      LOG_PROMPTS: false,
    });
    expect(result.DATABASE_URL).toBeUndefined();
    expect(result.ACCESS_CODE).toBeUndefined();
    expect(result.AI_MODEL_PRICES_JSON).toBeUndefined();
  });

  it("applies the ENGINE.md section 20 default of every tunable", () => {
    expect(parseEnv({})).toMatchObject({
      MAX_AGENTS: 300,
      MAX_ROUNDS: 30,
      MAX_REPLICAS: 7,
      MAX_REPLICA_COST_USD: 2,
      MAX_RUN_GROUP_COST_USD: 10,
      MAX_CONCURRENT_RUNS: 3,
      MAX_QUEUED_RUNS: 28,
      AI_CONCURRENCY: 12,
      AI_MAX_RETRIES: 3,
      AI_CALL_TIMEOUT_MS: 60_000,
      AGENT_TEMPERATURE: 0.9,
      ANALYST_TEMPERATURE: 0.4,
      WRITER_TEMPERATURE: 0.4,
      MAX_SEED_CHARS: 300_000,
      MAX_SEEDS: 20,
      MAX_ENTITIES: 2_000,
      CHUNK_TOKENS: 3_000,
      CHUNK_OVERLAP_TOKENS: 200,
      DEFAULT_MAX_ACTIVE_PER_ROUND: 40,
      FEED_HALF_LIFE_HOURS: 12,
    });
  });

  it("takes every default from lib/config/limits.ts", () => {
    const result = parseEnv({});

    for (const [key, spec] of Object.entries(ENV_TUNABLES)) {
      expect(result).toHaveProperty(key, spec.default);
    }
    expect(result.PGLITE_DIR).toBe(DEFAULT_PGLITE_DIR);
    expect([result.AI_MODEL_AGENT, result.AI_MODEL_ANALYST, result.AI_MODEL_WRITER]).toEqual([
      DEFAULT_MODELS.agent,
      DEFAULT_MODELS.analyst,
      DEFAULT_MODELS.writer,
    ]);
  });

  it("ignores the retired names MODEL_* and MAX_RUN_COST_USD", () => {
    const result = parseEnv({ MODEL_AGENT: "old-model", MAX_RUN_COST_USD: "1" });

    expect(result.AI_MODEL_AGENT).toBe("claude-haiku-5-5");
    expect(result).not.toHaveProperty("MODEL_AGENT");
    expect(result).not.toHaveProperty("MAX_RUN_COST_USD");
  });

  it("treats empty and whitespace-only values as unset", () => {
    const result = parseEnv({ DATABASE_URL: "", AI_CONCURRENCY: "  ", PGLITE_DIR: "" });

    expect(result.DATABASE_DRIVER).toBe("pglite");
    expect(result.AI_CONCURRENCY).toBe(12);
    expect(result.PGLITE_DIR).toBe(DEFAULT_PGLITE_DIR);
  });

  it("returns a frozen object", () => {
    expect(Object.isFrozen(parseEnv({}))).toBe(true);
  });
});

describe("parseEnv derived defaults", () => {
  it("defaults DATABASE_DRIVER to postgres when DATABASE_URL is set", () => {
    const result = parseEnv({ DATABASE_URL: "postgres://u:p@db.example.com:6543/postgres" });

    expect(result.DATABASE_DRIVER).toBe("postgres");
  });

  it("keeps an explicit DATABASE_DRIVER even when DATABASE_URL is set", () => {
    const result = parseEnv({
      DATABASE_DRIVER: "pglite",
      DATABASE_URL: "postgresql://u:p@db.example.com:6543/postgres",
    });

    expect(result.DATABASE_DRIVER).toBe("pglite");
  });

  it.each([
    [{ ANTHROPIC_API_KEY: "a" }, "anthropic"],
    [{ OPENAI_API_KEY: "o" }, "openai"],
    [{ OPENROUTER_API_KEY: "r" }, "openrouter"],
    [{ ANTHROPIC_API_KEY: "a", OPENAI_API_KEY: "o" }, "anthropic"],
  ] as const)("infers AI_PROVIDER from the first available key (%o)", (source, expected) => {
    expect(parseEnv(source).AI_PROVIDER).toBe(expected);
  });

  it("keeps AI_PROVIDER=mock even when keys are present", () => {
    expect(parseEnv({ AI_PROVIDER: "mock", ANTHROPIC_API_KEY: "a" }).AI_PROVIDER).toBe("mock");
  });

  it("coerces numbers and booleans from strings", () => {
    const result = parseEnv({
      AI_CONCURRENCY: "4",
      MAX_REPLICA_COST_USD: "2.5",
      MAX_REPLICAS: "3",
      LOG_PROMPTS: "true",
    });

    expect(result.AI_CONCURRENCY).toBe(4);
    expect(result.MAX_REPLICA_COST_USD).toBe(2.5);
    expect(result.MAX_REPLICAS).toBe(3);
    expect(result.LOG_PROMPTS).toBe(true);
  });

  it.each(["false", "0", "no", "off"])("parses LOG_PROMPTS=%s as false", (value) => {
    expect(parseEnv({ LOG_PROMPTS: value }).LOG_PROMPTS).toBe(false);
  });
});

describe("parseEnv ranges (ENGINE.md section 20)", () => {
  const RANGES = [
    ["MAX_AGENTS", 20, 300],
    ["MAX_ROUNDS", 1, 30],
    ["MAX_REPLICAS", 1, 7],
    ["MAX_REPLICA_COST_USD", 0.01, 50],
    ["MAX_RUN_GROUP_COST_USD", 0.01, 200],
    ["MAX_CONCURRENT_RUNS", 1, 10],
    ["MAX_QUEUED_RUNS", 7, 100],
    ["AI_CONCURRENCY", 1, 16],
    ["AI_MAX_RETRIES", 0, 5],
    ["AI_CALL_TIMEOUT_MS", 10_000, 120_000],
    ["AGENT_TEMPERATURE", 0, 1.5],
    ["ANALYST_TEMPERATURE", 0, 1.5],
    ["WRITER_TEMPERATURE", 0, 1.5],
    ["CHUNK_TOKENS", 1_000, 6_000],
    ["CHUNK_OVERLAP_TOKENS", 0, 500],
    ["DEFAULT_MAX_ACTIVE_PER_ROUND", 5, 120],
    ["FEED_HALF_LIFE_HOURS", 1, 72],
  ] as const;

  it.each(RANGES)("accepts %s at its bounds %s and %s", (key, min, max) => {
    expect(parseEnv({ [key]: String(min) })[key]).toBe(min);
    expect(parseEnv({ [key]: String(max) })[key]).toBe(max);
  });

  it.each(RANGES)("rejects %s below %s and above %s, naming the variable", (key, min, max) => {
    const step = Number.isInteger(min) && Number.isInteger(max) ? 1 : 0.01;

    for (const value of [min - step, max + step]) {
      const problems = failure({ [key]: String(value) })?.problems ?? [];
      expect(problems.some((problem) => problem.startsWith(`${key}:`))).toBe(true);
    }
  });

  it("rejects values above the design envelope of 300 agents, 30 rounds and 7 replicas", () => {
    const problems = failure({ MAX_AGENTS: "301", MAX_ROUNDS: "31", MAX_REPLICAS: "8" })?.problems;

    expect(problems?.map((problem) => problem.split(":")[0])).toEqual([
      "MAX_AGENTS",
      "MAX_ROUNDS",
      "MAX_REPLICAS",
    ]);
  });

  it("requires whole numbers for counts and accepts fractions for hours and money", () => {
    expect(failure({ MAX_SEEDS: "1.5" })).toBeInstanceOf(EnvValidationError);
    expect(failure({ AI_CALL_TIMEOUT_MS: "15000.5" })).toBeInstanceOf(EnvValidationError);
    expect(parseEnv({ FEED_HALF_LIFE_HOURS: "1.5" }).FEED_HALF_LIFE_HOURS).toBe(1.5);
    expect(parseEnv({ MAX_RUN_GROUP_COST_USD: "0.25" }).MAX_RUN_GROUP_COST_USD).toBe(0.25);
  });

  it.each(["MAX_SEEDS", "MAX_SEED_CHARS", "MAX_ENTITIES"])(
    "accepts any positive whole number for %s",
    (key) => {
      expect(parseEnv({ [key]: "1000000" })).toHaveProperty(key, 1_000_000);
      expect(failure({ [key]: "0" })).toBeInstanceOf(EnvValidationError);
    },
  );
});

describe("parseEnv validation", () => {
  it.each([
    ["DATABASE_DRIVER", "mysql"],
    ["JOB_DRIVER", "celery"],
    ["AI_PROVIDER", "gemini"],
    ["AI_CONCURRENCY", "abc"],
    ["AI_CONCURRENCY", "0"],
    ["AI_CONCURRENCY", "1.5"],
    ["MAX_AGENTS", "-1"],
    ["MAX_REPLICA_COST_USD", "-5"],
    ["LOG_PROMPTS", "maybe"],
    ["LOG_LEVEL", "verbose"],
    ["DATABASE_URL", "http://example.com/db"],
    ["DIRECT_URL", "mysql://example.com/db"],
  ])("rejects %s=%s", (key, value) => {
    expect(() => parseEnv({ [key]: value })).toThrow(EnvValidationError);
  });

  it("names every offending variable in the error", () => {
    const problems = failure({ JOB_DRIVER: "celery", MAX_ROUNDS: "zero" })?.problems ?? [];

    expect(problems.some((p) => p.startsWith("JOB_DRIVER"))).toBe(true);
    expect(problems.some((p) => p.startsWith("MAX_ROUNDS"))).toBe(true);
  });

  it("requires DATABASE_URL when DATABASE_DRIVER=postgres", () => {
    expect(() => parseEnv({ DATABASE_DRIVER: "postgres" })).toThrow(/DATABASE_URL/);
  });

  it.each([
    ["anthropic", "ANTHROPIC_API_KEY"],
    ["openai", "OPENAI_API_KEY"],
    ["openrouter", "OPENROUTER_API_KEY"],
  ])("requires the API key when AI_PROVIDER=%s", (provider, key) => {
    expect(() => parseEnv({ AI_PROVIDER: provider })).toThrow(new RegExp(key));
  });

  it("never echoes secret values in error messages", () => {
    const secret = "s3cr3t-password-value";

    expect(() => parseEnv({ DATABASE_URL: `http://user:${secret}@host/db` })).toThrow(
      expect.objectContaining({ message: expect.not.stringContaining(secret) }),
    );
  });
});

describe("LOG_LEVEL", () => {
  it.each(["debug", "info", "warn", "error"] as const)("accepts %s", (level) => {
    expect(parseEnv({ LOG_LEVEL: level }).LOG_LEVEL).toBe(level);
  });

  it.each([
    ["INFO", "info"],
    ["Warn", "warn"],
    ["DEBUG", "debug"],
  ] as const)("accepts %s in any case as %s", (value, level) => {
    expect(parseEnv({ LOG_LEVEL: value }).LOG_LEVEL).toBe(level);
    expect(readLogLevel({ LOG_LEVEL: value })).toBe(level);
  });

  it("is read on its own by readLogLevel, which never throws", () => {
    expect(readLogLevel({ LOG_LEVEL: " warn " })).toBe("warn");
    expect(readLogLevel({})).toBe("info");
    expect(readLogLevel({ LOG_LEVEL: "verbose", JOB_DRIVER: "celery" })).toBe("info");
  });
});

describe("AI_MODEL_PRICES_JSON", () => {
  it("parses a price table in USD per million tokens into a frozen record", () => {
    const json = JSON.stringify({ "gpt-5.5-mini": { input: 0.25, output: 2, cacheRead: 0.025 } });

    const prices = parseEnv({ AI_MODEL_PRICES_JSON: json }).AI_MODEL_PRICES_JSON;

    expect(prices).toEqual({ "gpt-5.5-mini": { input: 0.25, output: 2, cacheRead: 0.025 } });
    expect(Object.isFrozen(prices)).toBe(true);
  });

  it.each([
    ["not JSON", "{model: 1}"],
    ["a price missing", '{"m":{"input":1,"output":2}}'],
    ["a negative price", '{"m":{"input":-1,"output":2,"cacheRead":0}}'],
    ["a price as text", '{"m":{"input":"1","output":2,"cacheRead":0}}'],
    ["not an object", '"claude-haiku-5-5"'],
  ])("rejects %s", (_label, json) => {
    const problems = failure({ AI_MODEL_PRICES_JSON: json })?.problems ?? [];

    expect(problems.length).toBeGreaterThan(0);
    expect(problems.every((problem) => problem.startsWith("AI_MODEL_PRICES_JSON"))).toBe(true);
  });

  it("does not echo malformed JSON in the error", () => {
    const json = "{not-json private-note}";

    expect(failure({ AI_MODEL_PRICES_JSON: json })?.message).not.toContain("private-note");
  });
});

describe("ACCESS_CODE", () => {
  it("rejects a code shorter than 12 characters without echoing it", () => {
    const error = failure({ ACCESS_CODE: "short-code" });

    expect(error?.message).toMatch(/ACCESS_CODE: must be at least 12 characters/);
    expect(error?.message).not.toContain("short-code");
  });

  it("accepts a code of 12 characters", () => {
    expect(parseEnv({ ACCESS_CODE: "abcdefghijkl" }).ACCESS_CODE).toBe("abcdefghijkl");
  });
});

describe("platform values read by /api/health (T3.1)", () => {
  it("passes INNGEST_DEV and VERCEL_GIT_COMMIT_SHA through", () => {
    expect(
      parseEnv({ ACCESS_CODE: "abcdefghijkl", INNGEST_DEV: "1", VERCEL_GIT_COMMIT_SHA: "3f2a9c1" }),
    ).toMatchObject({
      ACCESS_CODE: "abcdefghijkl",
      INNGEST_DEV: "1",
      VERCEL_GIT_COMMIT_SHA: "3f2a9c1",
    });
  });

  it("leaves both unset by default", () => {
    const result = parseEnv({});

    expect(result.INNGEST_DEV).toBeUndefined();
    expect(result.VERCEL_GIT_COMMIT_SHA).toBeUndefined();
  });
});

describe("deployment guards on Vercel (ARCHITECTURE.md section 9.4)", () => {
  it("refuses PGlite on Vercel production and preview deployments", () => {
    const defaulted = failure(VERCEL_PRODUCTION)?.problems ?? [];
    const explicit =
      failure({ ...VERCEL_PRODUCTION, DATABASE_DRIVER: "pglite", DATABASE_URL: POOLER_URL })
        ?.problems ?? [];

    expect(defaulted.some((problem) => problem.startsWith("DATABASE_DRIVER:"))).toBe(true);
    expect(explicit.some((problem) => problem.startsWith("DATABASE_DRIVER:"))).toBe(true);
  });

  it("accepts Postgres on Vercel", () => {
    expect(parseEnv({ ...VERCEL_PRODUCTION, DATABASE_URL: POOLER_URL }).DATABASE_DRIVER).toBe(
      "postgres",
    );
  });

  it.each([
    ["a local production server", { NODE_ENV: "production" }],
    ["vercel dev", { VERCEL: "1", NODE_ENV: "development" }],
  ])("allows PGlite and inline jobs with a live provider on %s", (_label, platform) => {
    const result = parseEnv({ ...platform, ANTHROPIC_API_KEY: "a" });

    expect(result).toMatchObject({ DATABASE_DRIVER: "pglite", JOB_DRIVER: "inline" });
  });

  it("allows the inline job driver on Vercel only with the mock provider", () => {
    const onVercel = { ...VERCEL_PRODUCTION, DATABASE_URL: POOLER_URL };

    expect(parseEnv(onVercel).JOB_DRIVER).toBe("inline");
    expect(failure({ ...onVercel, ANTHROPIC_API_KEY: "a" })?.problems).toEqual([
      expect.stringMatching(/^JOB_DRIVER: .*AI_PROVIDER=mock/),
    ]);
    expect(
      parseEnv({
        ...onVercel,
        ANTHROPIC_API_KEY: "a",
        JOB_DRIVER: "inngest",
        INNGEST_EVENT_KEY: "event",
        INNGEST_SIGNING_KEY: "signing",
      }).JOB_DRIVER,
    ).toBe("inngest");
  });

  it("requires both Inngest keys for the Inngest driver on Vercel", () => {
    const onVercel = {
      ...VERCEL_PRODUCTION,
      DATABASE_URL: POOLER_URL,
      ANTHROPIC_API_KEY: "a",
      JOB_DRIVER: "inngest",
    };

    expect(failure(onVercel)?.problems).toEqual([
      expect.stringMatching(/^INNGEST_EVENT_KEY: .*Vercel/),
      expect.stringMatching(/^INNGEST_SIGNING_KEY: .*Vercel/),
    ]);
    expect(failure({ ...onVercel, INNGEST_EVENT_KEY: "event" })?.problems).toEqual([
      expect.stringMatching(/^INNGEST_SIGNING_KEY:/),
    ]);
  });

  it("does not require the keys off Vercel (local Dev Server)", () => {
    expect(parseEnv({ JOB_DRIVER: "inngest" }).JOB_DRIVER).toBe("inngest");
  });
});

describe(".env.example", () => {
  const text = readFileSync(path.join(process.cwd(), ".env.example"), "utf8");
  const documented = new Set(
    [...text.matchAll(/^# ([A-Z][A-Z0-9_]*)=/gm)].map((match) => match[1]),
  );

  it("documents every variable that lib/config/env.ts parses", () => {
    expect(ENV_KEYS.filter((name) => !documented.has(name))).toEqual([]);
  });

  it("uses only the canonical names", () => {
    const retired = [...documented].filter((name) => /^MODEL_|^MAX_RUN_COST_USD$/.test(name));

    expect(retired).toEqual([]);
  });
});

describe("test environment (tests/setup/env.ts)", () => {
  /** Read by lib/config besides the schema: the Vercel guards, runtime.ts and app.ts. */
  const PLATFORM_NAMES = [
    "NODE_ENV",
    "VERCEL",
    "VERCEL_ENV",
    "NEXT_PUBLIC_APP_NAME",
    "ENABLE_DEV_UI",
  ];

  it("blanks or pins every variable lib/config reads, so the shell never leaks into tests", () => {
    const uncovered = [...ENV_KEYS, ...PLATFORM_NAMES].filter((name) => !(name in TEST_ENV));

    expect(uncovered).toEqual([]);
  });

  it("checks the real schema keys, so the guard above is not vacuous", () => {
    expect(ENV_KEYS).toEqual(expect.arrayContaining([...Object.keys(ENV_TUNABLES), "LOG_LEVEL"]));
  });
});

describe("getEnv and env", () => {
  afterEach(() => {
    vi.unstubAllEnvs();
    clearEnvCache();
  });

  it("reads process.env and caches the result until cleared", () => {
    vi.stubEnv("JOB_DRIVER", "inngest");
    clearEnvCache();

    const first = getEnv();
    vi.stubEnv("JOB_DRIVER", "inline");

    expect(first.JOB_DRIVER).toBe("inngest");
    expect(getEnv()).toBe(first);

    clearEnvCache();
    expect(getEnv().JOB_DRIVER).toBe("inline");
  });

  it("exposes the same values through the lazy env object", () => {
    vi.stubEnv("MAX_ROUNDS", "12");
    clearEnvCache();

    expect(env.MAX_ROUNDS).toBe(12);
    expect("MAX_ROUNDS" in env).toBe(true);
    expect({ ...env }).toEqual({ ...getEnv() });
  });

  it("is read-only", () => {
    const view = env as Record<string, unknown>;

    expect(() => {
      view.MAX_ROUNDS = 99;
    }).toThrow(TypeError);
    expect(() => Object.defineProperty(view, "MAX_ROUNDS", { value: 1 })).toThrow(TypeError);
    expect(() => delete view.MAX_ROUNDS).toThrow(TypeError);
  });
});

describe("USE_FIXTURES (temporary UI-lane flag, removed in T4.7.5)", () => {
  it("defaults to off", () => {
    expect(parseEnv({}).USE_FIXTURES).toBe(false);
  });

  it("turns on with 1", () => {
    expect(parseEnv({ USE_FIXTURES: "1" }).USE_FIXTURES).toBe(true);
  });
});
