import { afterEach, describe, expect, it, vi } from "vitest";

import {
  DEFAULT_MODELS,
  DEFAULT_PGLITE_DIR,
  EnvValidationError,
  clearEnvCache,
  env,
  getEnv,
  parseEnv,
} from "./env";

describe("parseEnv defaults", () => {
  it("resolves a zero-setup configuration from an empty environment", () => {
    // Arrange
    const source = {};

    // Act
    const result = parseEnv(source);

    // Assert
    expect(result).toMatchObject({
      DATABASE_DRIVER: "pglite",
      PGLITE_DIR: DEFAULT_PGLITE_DIR,
      JOB_DRIVER: "inline",
      AI_PROVIDER: "mock",
      MODEL_AGENT: DEFAULT_MODELS.agent,
      MODEL_ANALYST: DEFAULT_MODELS.analyst,
      MODEL_WRITER: DEFAULT_MODELS.writer,
      AI_CONCURRENCY: 12,
      MAX_RUN_COST_USD: 10,
      MAX_CONCURRENT_RUNS: 2,
      MAX_AGENTS: 300,
      MAX_ROUNDS: 30,
      MAX_REPLICAS: 7,
      LOG_PROMPTS: false,
    });
    expect(result.DATABASE_URL).toBeUndefined();
    expect(result.ACCESS_CODE).toBeUndefined();
  });

  it("uses the documented model ids", () => {
    expect(DEFAULT_MODELS).toEqual({
      agent: "claude-haiku-5-5",
      analyst: "claude-sonnet-5-5",
      writer: "claude-sonnet-5-5",
    });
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
      MAX_RUN_COST_USD: "2.5",
      MAX_REPLICAS: "3",
      LOG_PROMPTS: "true",
    });

    expect(result.AI_CONCURRENCY).toBe(4);
    expect(result.MAX_RUN_COST_USD).toBe(2.5);
    expect(result.MAX_REPLICAS).toBe(3);
    expect(result.LOG_PROMPTS).toBe(true);
  });

  it.each(["false", "0", "no", "off"])("parses LOG_PROMPTS=%s as false", (value) => {
    expect(parseEnv({ LOG_PROMPTS: value }).LOG_PROMPTS).toBe(false);
  });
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
    ["MAX_RUN_COST_USD", "-5"],
    ["LOG_PROMPTS", "maybe"],
    ["DATABASE_URL", "http://example.com/db"],
    ["DIRECT_URL", "mysql://example.com/db"],
  ])("rejects %s=%s", (key, value) => {
    expect(() => parseEnv({ [key]: value })).toThrow(EnvValidationError);
  });

  it("names every offending variable in the error", () => {
    let caught: unknown;
    try {
      parseEnv({ JOB_DRIVER: "celery", MAX_ROUNDS: "zero" });
    } catch (error) {
      caught = error;
    }

    expect(caught).toBeInstanceOf(EnvValidationError);
    const problems = (caught as EnvValidationError).problems;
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
