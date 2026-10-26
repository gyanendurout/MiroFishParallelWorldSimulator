import { APICallError } from "ai";
import { MockLanguageModelV4 } from "ai/test";
import { afterEach, describe, expect, it, vi } from "vitest";
import { z } from "zod";

import { parseEnv, type Env } from "@/lib/config/env";
import { InternalError, UpstreamAiError } from "@/lib/utils/errors";

import { createLimiter, type Limiter } from "./concurrency";
import type { ModelResolver } from "./provider";
import {
  createAiClient,
  structuredCall,
  type AiWarningCode,
  type StructuredCallDeps,
} from "./structured";
import type { LlmCallRecord, StructuredCallArgs } from "./types";

const WireSchema = z.object({ answer: z.string(), score: z.number() });
const StrictSchema = z.object({ answer: z.string().min(1), score: z.number().min(0).max(1) });
type Wire = z.infer<typeof WireSchema>;
const VALID = JSON.stringify({ answer: "post", score: 0.4 });
const LIVE_ENV = { AI_PROVIDER: "anthropic", ANTHROPIC_API_KEY: "test-key" } as const;

const usage = {
  inputTokens: { total: 1_000, noCache: 100, cacheRead: 900, cacheWrite: undefined },
  outputTokens: { total: 50, text: 50, reasoning: undefined },
};
const reply = (text: string, finish: "stop" | "length" | "content-filter" = "stop") => ({
  content: [{ type: "text" as const, text }],
  finishReason: { unified: finish, raw: finish },
  usage,
  warnings: [],
});
type Script = () => ReturnType<typeof reply> | Promise<ReturnType<typeof reply>>;
type Warned = [AiWarningCode, Record<string, unknown>];

const apiError = (statusCode: number, responseHeaders: Record<string, string> = {}) =>
  new APICallError({
    message: `HTTP ${statusCode}`,
    url: "https://api.example.test",
    requestBodyValues: {},
    statusCode,
    responseHeaders,
  });
const failWith =
  (error: unknown): Script =>
  () => {
    throw error;
  };

interface HarnessOptions {
  readonly env?: Env;
  readonly modelId?: string;
  readonly limiter?: Limiter;
  readonly now?: () => number;
}

function harness(responses: readonly Script[], options: HarnessOptions = {}) {
  const prompts: Record<string, unknown>[] = [];
  let call = 0;
  const model = new MockLanguageModelV4({
    doGenerate: async (callOptions) => {
      prompts.push(callOptions as unknown as Record<string, unknown>);
      const next = responses[Math.min(call, responses.length - 1)];
      call += 1;
      if (!next) throw new Error("no scripted response");
      return next();
    },
  });
  const modelId = options.modelId ?? "claude-haiku-5-5";
  const models: ModelResolver = {
    provider: "anthropic",
    modelId: () => modelId,
    languageModel: () => model,
  };
  const limiter = options.limiter ?? createLimiter({ limit: 12, now: () => 0 });
  const records: LlmCallRecord[] = [];
  const warnings: AiWarningCode[] = [];
  const waits: number[] = [];
  const deps: StructuredCallDeps = {
    env: options.env ?? parseEnv(LIVE_ENV),
    models,
    limiter,
    onCall: async (record) => void records.push(record),
    onWarning: (code) => void warnings.push(code),
    sleep: async (ms) => void waits.push(ms),
    random: () => 0.5,
    now: options.now ?? (() => 0),
  };
  return { deps, prompts, records, warnings, waits, limiter, calls: () => call };
}

const args = (
  overrides: Partial<StructuredCallArgs<Wire, Wire>> = {},
): StructuredCallArgs<Wire, Wire> => ({
  purpose: "agent_turn",
  llmSchema: WireSchema,
  schema: StrictSchema,
  normalize: (raw) => raw,
  instructions: [
    { text: "World block", cache: true },
    { text: "Persona block", cache: true },
  ],
  prompt: "What do you do now?",
  maxOutputTokens: 700,
  temperature: 0.9,
  promptVersion: "agent-turn@1",
  mockContext: null,
  mockSeedKey: "pws:1:mock:agent_turn:1:0",
  ref: {
    scenarioId: "00000000-0000-7000-8000-000000000001",
    refType: "run",
    refId: "00000000-0000-7000-8000-000000000002",
  },
  stepId: "round-01-batch-01",
  ...overrides,
});
const NONE = (): Wire => ({ answer: "none", score: 0 });

afterEach(() => {
  vi.restoreAllMocks();
});

describe("structuredCall", () => {
  it("returns the validated value and records usage, cost and status ok", async () => {
    const h = harness([() => reply(VALID)]);

    const result = await structuredCall(args(), h.deps);

    expect(result).toMatchObject({ value: { answer: "post", score: 0.4 }, status: "ok" });
    expect(h.records).toEqual([
      expect.objectContaining({
        attempt: 1,
        status: "ok",
        inputTokens: 100,
        cacheReadTokens: 900,
        outputTokens: 50,
        costUsd: 0.000044,
        errorCode: null,
      }),
    ]);
  });

  it("sends explicit maxOutputTokens, cache breakpoints, low effort and no temperature to a 5.5 model", async () => {
    const h = harness([() => reply(VALID)]);

    await structuredCall(args(), h.deps);
    const sent = h.prompts[0] as {
      maxOutputTokens: number;
      temperature?: number;
      prompt: { role: string; providerOptions?: unknown }[];
      providerOptions: unknown;
    };

    expect(sent.maxOutputTokens).toBe(700);
    expect(sent.temperature).toBeUndefined();
    expect(sent.prompt[0]).toMatchObject({
      role: "system",
      providerOptions: { anthropic: { cacheControl: { type: "ephemeral" } } },
    });
    expect(sent.providerOptions).toEqual({
      anthropic: { effort: "low", structuredOutputMode: "outputFormat" },
    });
  });

  it("repairs once after invalid JSON and reports status repaired", async () => {
    const h = harness([() => reply("not json"), () => reply(VALID)]);

    const result = await structuredCall(args(), h.deps);
    const repairCall = h.prompts[1] as { prompt: { role: string; content: unknown }[] };

    expect(result.status).toBe("repaired");
    expect(h.records.map((r) => [r.attempt, r.status, r.errorCode])).toEqual([
      [1, "repaired", "schema_invalid"],
      [2, "repaired", null],
    ]);
    expect(h.prompts.map((p) => p.temperature)).toEqual([undefined, undefined]);
    expect(JSON.stringify(repairCall.prompt.at(-1))).toContain("did not match the required format");
    expect(h.warnings).toEqual(["llm.schema_repair"]);
  });

  it("sends the temperature, capped at 0.3 for the repair, only to models that take one", async () => {
    const gpt = { "gpt-5": { input: 1.25, output: 10, cacheRead: 0.125 } };
    const env = parseEnv({ ...LIVE_ENV, AI_MODEL_PRICES_JSON: JSON.stringify(gpt) });
    const h = harness([() => reply("not json"), () => reply(VALID)], { env, modelId: "gpt-5" });

    await structuredCall(args(), h.deps);

    expect(h.prompts.map((p) => p.temperature)).toEqual([0.9, 0.3]);
  });

  it("repairs when the strict schema rejects the normalised value", async () => {
    const h = harness([
      () => reply(JSON.stringify({ answer: "", score: 3 })),
      () => reply(JSON.stringify({ answer: "ok", score: 1 })),
    ]);

    expect((await structuredCall(args(), h.deps)).status).toBe("repaired");
  });

  it("doubles maxOutputTokens for the repair after a length stop, up to twice the purpose budget", async () => {
    const h = harness([() => reply('{"answer": "po', "length"), () => reply(VALID)]);

    const result = await structuredCall(args({ maxOutputTokens: 1_000 }), h.deps);

    expect(result.status).toBe("repaired");
    expect(h.prompts.map((p) => p.maxOutputTokens)).toEqual([1_000, 1_400]);
    expect(h.records.map((r) => r.errorCode)).toEqual(["max_tokens", null]);
  });

  it.each([
    ["length", "max_tokens", [700, 1_400]],
    ["content-filter", "refusal", [700, 700]],
  ] as const)("codes an empty reply that stopped on %s as %s", async (finish, code, budgets) => {
    const h = harness([() => reply("", finish), () => reply(VALID)]);

    const result = await structuredCall(args(), h.deps);

    expect(result.status).toBe("repaired");
    expect(h.records.map((r) => r.errorCode)).toEqual([code, null]);
    expect(h.prompts.map((p) => p.maxOutputTokens)).toEqual([...budgets]);
  });

  it("uses the fallback when both attempts return invalid output", async () => {
    const h = harness([() => reply("nope")]);

    const result = await structuredCall(args({ fallback: NONE }), h.deps);

    expect(result).toMatchObject({ status: "fallback", value: { answer: "none", score: 0 } });
    expect(h.records.map((r) => r.status)).toEqual(["fallback", "fallback"]);
    expect(h.warnings).toEqual(["llm.schema_repair", "llm.fallback"]);
  });

  it("records both attempts as failed and rethrows when the fallback itself throws", async () => {
    const h = harness([() => reply("nope")]);
    const broken = new Error("fallback failed");
    const fallback = (): Wire => {
      throw broken;
    };

    const error: unknown = await structuredCall(args({ fallback }), h.deps).catch(
      (e: unknown) => e,
    );

    expect(error).toBe(broken);
    expect(h.records.map((r) => [r.attempt, r.status])).toEqual([
      [1, "failed"],
      [2, "failed"],
    ]);
  });

  it("keeps the reply's text out of the schema-repair and fallback warnings", async () => {
    // Arrange: broken JSON, then JSON of the wrong types; both quote a marker the model wrote.
    const marker = "LEAK-7731";
    const h = harness([
      () => reply(`{"answer": "${marker}", "score": `),
      () => reply(JSON.stringify({ answer: 7, score: marker })),
    ]);
    const warned: Warned[] = [];

    // Act
    const result = await structuredCall(args({ fallback: NONE }), {
      ...h.deps,
      onWarning: (code, data) => void warned.push([code, data]),
    });

    // Assert
    expect(result.status).toBe("fallback");
    expect(warned.map(([code]) => code)).toEqual(["llm.schema_repair", "llm.fallback"]);
    expect(JSON.stringify(warned)).not.toContain(marker);
    expect(warned[1]?.[1]).toMatchObject({
      issues: expect.arrayContaining([expect.stringMatching(/^answer: /)]),
    });
  });

  it("masks record keys the reply chose and caps each issue line in warning payloads", async () => {
    // Arrange: a record keyed by the model with a long hostile key, and a long refinement message.
    const hostile = `IGNORE-PREVIOUS-INSTRUCTIONS-${"x".repeat(400)}`;
    const Weights = z.object({ weights: z.record(z.string(), z.number()), note: z.string() });
    const StrictWeights = z.object({
      weights: z.record(z.string(), z.number().max(1)),
      note: z.string().refine(() => false, { message: "m".repeat(1_000) }),
    });
    type Weighted = z.infer<typeof Weights>;
    const h = harness([() => reply(JSON.stringify({ weights: { [hostile]: 7 }, note: "n" }))]);
    const warned: Warned[] = [];
    const call: StructuredCallArgs<Weighted, Weighted> = {
      ...args(),
      llmSchema: Weights,
      schema: StrictWeights,
      normalize: (raw) => raw,
      fallback: () => ({ weights: {}, note: "" }),
    };

    // Act
    const result = await structuredCall(call, {
      ...h.deps,
      onWarning: (code, data) => void warned.push([code, data]),
    });

    // Assert
    const issues = warned.flatMap(([, data]) => data.issues as string[]);
    expect(result.status).toBe("fallback");
    expect(JSON.stringify(warned)).not.toContain("IGNORE-PREVIOUS");
    expect(issues).toContain("weights.*: Too big: expected number to be <=1");
    expect(issues.every((line) => line.length <= 300)).toBe(true);
  });

  it("throws UpstreamAiError output_invalid (502, not retryable) without a fallback and records failed attempts", async () => {
    const h = harness([() => reply("nope")]);

    const error: unknown = await structuredCall(args(), h.deps).catch((e: unknown) => e);

    expect(error).toBeInstanceOf(UpstreamAiError);
    expect(error).toMatchObject({
      status: 502,
      retryable: false,
      details: { provider: "anthropic", reason: "output_invalid" },
      message: "The model could not produce a valid agent_turn result.",
    });
    expect(h.records.map((r) => r.status)).toEqual(["failed", "failed"]);
  });

  it("refuses a call without an explicit maxOutputTokens (FR-COST-08)", async () => {
    const h = harness([() => reply("{}")]);
    const call = structuredCall(args({ maxOutputTokens: 0 }), h.deps);

    await expect(call).rejects.toThrow(InternalError);
    await expect(call).rejects.toThrow(/maxOutputTokens/);
  });
});

describe("provider failures (ENGINE.md section 16.5)", () => {
  it.each([
    [400, "provider_error", 502, false, 1],
    [401, "provider_error", 502, false, 1],
    [403, "provider_error", 502, false, 1],
    [404, "provider_error", 502, false, 1],
    [408, "provider_unavailable", 503, true, 4],
    [409, "provider_error", 502, false, 1],
    [422, "provider_error", 502, false, 1],
    [429, "provider_unavailable", 503, true, 4],
    [500, "provider_unavailable", 503, true, 4],
    [503, "provider_unavailable", 503, true, 4],
    [529, "provider_unavailable", 503, true, 4],
  ] as const)(
    "maps HTTP %i to %s (%i, retryable %s) after %i call(s) and never falls back",
    async (statusCode, reason, status, retryable, calls) => {
      const h = harness([failWith(apiError(statusCode))]);

      const error: unknown = await structuredCall(args({ fallback: NONE }), h.deps).catch(
        (e: unknown) => e,
      );

      expect(error).toBeInstanceOf(UpstreamAiError);
      expect(error).toMatchObject({
        status,
        retryable,
        details: { provider: "anthropic", reason },
        message: expect.stringMatching(reason === "provider_error" ? /rejected/ : /unavailable/),
      });
      expect(h.calls()).toBe(calls);
      expect(h.records.map((r) => [r.status, r.errorCode])).toEqual([
        ["failed", classifiedCode(statusCode)],
      ]);
      expect(h.warnings).not.toContain("llm.fallback");
    },
  );

  it("treats a timeout as an outage once the retries are spent", async () => {
    const h = harness([failWith(new DOMException("The operation timed out", "TimeoutError"))]);

    await expect(structuredCall(args({ fallback: NONE }), h.deps)).rejects.toMatchObject({
      status: 503,
      details: { reason: "provider_unavailable" },
    });
    expect(h.calls()).toBe(4);
    expect(h.records.map((r) => r.errorCode)).toEqual(["timeout"]);
  });

  it("reports exhausted retries as provider_unavailable with the provider's retry-after", async () => {
    const h = harness([failWith(apiError(429, { "retry-after": "1" }))]);

    const error: unknown = await structuredCall(args(), h.deps).catch((e: unknown) => e);

    expect(error).toMatchObject({
      status: 503,
      retryable: true,
      details: { reason: "provider_unavailable", retryAfterMs: 1_000 },
    });
    expect(h.calls()).toBe(4);
    expect(h.waits).toEqual([1_000, 1_000, 1_000]);
  });

  it("stops retrying when retry-after is longer than 30 s", async () => {
    const h = harness([failWith(apiError(429, { "retry-after": "120" }))]);

    const error: unknown = await structuredCall(args(), h.deps).catch((e: unknown) => e);

    expect(error).toMatchObject({
      status: 503,
      details: { reason: "provider_unavailable", retryAfterMs: 120_000 },
    });
    expect(h.calls()).toBe(1);
    expect(h.waits).toEqual([]);
  });

  it("cuts a hung try at the call's remaining budget instead of the per-try timeout", async () => {
    // Arrange: a provider that never answers; a 50 ms budget against a 10 s per-try timeout.
    const env = parseEnv({ ...LIVE_ENV, AI_MAX_RETRIES: "0", AI_CALL_TIMEOUT_MS: "10000" });
    const hung = new MockLanguageModelV4({
      doGenerate: ({ abortSignal }) =>
        new Promise((_, reject) => {
          abortSignal?.addEventListener("abort", () => reject(abortSignal.reason as Error));
        }),
    });
    const h = harness([() => reply(VALID)], { env });
    const models: ModelResolver = {
      provider: "anthropic",
      modelId: () => "claude-haiku-5-5",
      languageModel: () => hung,
    };
    const started = performance.now();

    // Act
    const error: unknown = await structuredCall(args(), {
      ...h.deps,
      models,
      callBudgetMs: 50,
    }).catch((e: unknown) => e);

    // Assert
    expect(performance.now() - started).toBeLessThan(5_000);
    expect(error).toMatchObject({ details: { reason: "provider_unavailable" } });
    expect(h.records.map((r) => r.errorCode)).toEqual(["timeout"]);
  });

  it.each([Number.NaN, Number.POSITIVE_INFINITY])(
    "treats a call budget of %s as the 120 s default, not as no budget",
    async (callBudgetMs) => {
      // Arrange: the 429 asks for 25 s when only 10 s of the default budget are left.
      const clock = { now: 0 };
      const busy: Script = () => {
        clock.now = 110_000;
        throw apiError(429, { "retry-after": "25" });
      };
      const h = harness([busy, () => reply(VALID)], { now: () => clock.now });

      // Act
      const error: unknown = await structuredCall(args(), { ...h.deps, callBudgetMs }).catch(
        (e: unknown) => e,
      );

      // Assert
      expect(error).toMatchObject({
        details: { reason: "provider_unavailable", retryAfterMs: 25_000 },
      });
      expect(h.calls()).toBe(1);
    },
  );

  it("retries 429 twice with backoff, halving the limiter once in the interval, then succeeds", async () => {
    const limited = failWith(apiError(429, { "retry-after": "0" }));
    const h = harness([limited, limited, () => reply(VALID)]);

    const result = await structuredCall(args(), h.deps);

    expect(result.status).toBe("ok");
    expect(h.calls()).toBe(3);
    expect(h.warnings).toEqual(["llm.backoff", "llm.backoff"]);
    expect(h.limiter.current).toBe(2);
  });

  it("tells the limiter about a final, unretried 429", async () => {
    const env = parseEnv({ ...LIVE_ENV, AI_MAX_RETRIES: "0" });
    const h = harness([failWith(apiError(429))], { env });

    await expect(structuredCall(args(), h.deps)).rejects.toBeInstanceOf(UpstreamAiError);
    expect(h.calls()).toBe(1);
    expect(h.limiter.current).toBe(2);
  });
});

/** The ledger error code of an HTTP failure (lib/ai/retry.ts). */
function classifiedCode(statusCode: number): string {
  if (statusCode === 429 || statusCode === 529) return "rate_limited";
  return statusCode === 408 ? "timeout" : "provider_error";
}

describe("abort (ENGINE.md section 0.2)", () => {
  const reason = new Error("cancelled by the operator");

  it("rethrows the reason of an already-aborted signal without a model call or a ledger row", async () => {
    const h = harness([() => reply(VALID)]);

    await expect(structuredCall(args({ signal: AbortSignal.abort(reason) }), h.deps)).rejects.toBe(
      reason,
    );
    expect(h.calls()).toBe(0);
    expect(h.records).toEqual([]);
  });

  it("rethrows the reason untouched when the call is aborted: no repair, no fallback", async () => {
    const controller = new AbortController();
    const h = harness([
      () => {
        controller.abort(reason);
        throw new DOMException("This operation was aborted", "AbortError");
      },
    ]);

    await expect(
      structuredCall(args({ signal: controller.signal, fallback: NONE }), h.deps),
    ).rejects.toBe(reason);
    expect(h.calls()).toBe(1);
    expect(h.records.map((r) => [r.status, r.errorCode])).toEqual([["failed", "aborted"]]);
    expect(h.warnings).toEqual([]);
  });

  it("does not repair after an invalid reply once the signal has aborted", async () => {
    const controller = new AbortController();
    const normalize = (raw: Wire): Wire => {
      controller.abort(reason);
      return raw;
    };
    const h = harness([() => reply(JSON.stringify({ answer: "", score: 3 })), () => reply(VALID)]);

    await expect(
      structuredCall(args({ signal: controller.signal, normalize, fallback: NONE }), h.deps),
    ).rejects.toBe(reason);
    expect(h.calls()).toBe(1);
    expect(h.records.map((r) => [r.status, r.errorCode])).toEqual([["failed", "schema_invalid"]]);
  });

  it("writes no ledger row for a call aborted while it waits for a limiter slot", async () => {
    // Arrange: one slot, held by a first call until the gate opens.
    let open: () => void = () => undefined;
    const gate = new Promise<void>((resolve) => {
      open = resolve;
    });
    const h = harness([async () => gate.then(() => reply(VALID))], {
      limiter: createLimiter({ limit: 1, now: () => 0 }),
    });
    const controller = new AbortController();

    // Act
    const holding = structuredCall(args(), h.deps);
    const queued = structuredCall(args({ signal: controller.signal }), h.deps);
    controller.abort(reason);
    await expect(queued).rejects.toBe(reason);
    open();
    await holding;

    // Assert: only the call that reached the provider is in the ledger.
    expect(h.calls()).toBe(1);
    expect(h.records.map((r) => r.status)).toEqual(["ok"]);
  });

  it("records a granted attempt and rethrows the original error when the limiter fails after the call", async () => {
    // Arrange: the slot is granted and the provider answers, then the limiter itself throws.
    const broken = new Error("slot release failed");
    const releaseFails: Limiter = {
      current: 1,
      onRateLimited: () => undefined,
      run: async (task) => {
        await task();
        throw broken;
      },
    };
    const h = harness([() => reply(VALID)], { limiter: releaseFails });

    // Act
    const error: unknown = await structuredCall(args({ fallback: NONE }), h.deps).catch(
      (e: unknown) => e,
    );

    // Assert: not a refused slot (no row, provider error) but a paid attempt and the original error.
    expect(error).toBe(broken);
    expect(h.calls()).toBe(1);
    expect(h.records.map((r) => [r.attempt, r.status, r.errorCode, r.costUsd])).toEqual([
      [1, "failed", null, 0.000044],
    ]);
  });

  it("ends a backoff wait when the signal aborts", async () => {
    const controller = new AbortController();
    const h = harness([failWith(apiError(429, { "retry-after": "1" }))]);
    const sleep = async (): Promise<void> => controller.abort(reason);

    await expect(
      structuredCall(args({ signal: controller.signal }), { ...h.deps, sleep }),
    ).rejects.toBe(reason);
    expect(h.calls()).toBe(1);
    expect(h.records.map((r) => r.errorCode)).toEqual(["aborted"]);
  });
});

describe("ledger records", () => {
  it("writes the rows one at a time, in attempt order", async () => {
    const h = harness([() => reply("nope")]);
    const order: number[] = [];
    let open = 0;
    let peak = 0;
    const onCall = async (row: LlmCallRecord): Promise<void> => {
      open += 1;
      peak = Math.max(peak, open);
      await new Promise((resolve) => setTimeout(resolve, 1));
      order.push(row.attempt);
      open -= 1;
    };

    await expect(structuredCall(args(), { ...h.deps, onCall })).rejects.toBeInstanceOf(
      UpstreamAiError,
    );
    expect({ peak, order }).toEqual({ peak: 1, order: [1, 2] });
  });

  it("logs a failed ledger write after a paid answer and still returns the answer", async () => {
    const stderr = vi.spyOn(console, "error").mockImplementation(() => undefined);
    const h = harness([() => reply(VALID)]);
    const onCall = async (): Promise<void> => {
      throw new Error("database unavailable");
    };

    const result = await structuredCall(args(), { ...h.deps, onCall });
    const lines = stderr.mock.calls.map(([line]) => JSON.parse(String(line)) as unknown);

    expect(result.value).toEqual({ answer: "post", score: 0.4 });
    expect(lines).toEqual([
      expect.objectContaining({ level: "error", msg: "llm_call.record_failed" }),
    ]);
  });

  it("warns llm.ledger_write_failed with the cost, model and attempt of an unwritten row", async () => {
    vi.spyOn(console, "error").mockImplementation(() => undefined);
    const h = harness([() => reply(VALID)]);
    const warned: Warned[] = [];
    const onCall = async (): Promise<void> => {
      throw new Error("database unavailable");
    };

    await structuredCall(args(), {
      ...h.deps,
      onCall,
      onWarning: (code, data) => void warned.push([code, data]),
    });

    expect(warned).toEqual([
      [
        "llm.ledger_write_failed",
        {
          costUsd: 0.000044,
          model: "claude-haiku-5-5",
          attempt: 1,
          errorMessage: "database unavailable",
          ref: args().ref,
        },
      ],
    ]);
  });

  it.each([
    [
      "throws",
      (): void => {
        throw new Error("job event write failed");
      },
    ],
    [
      "rejects",
      async (): Promise<void> => {
        throw new Error("job event write failed");
      },
    ],
  ])("keeps retrying a 429 when the warning sink %s during the backoff", async (_, onWarning) => {
    const stderr = vi.spyOn(console, "error").mockImplementation(() => undefined);
    const h = harness([failWith(apiError(429, { "retry-after": "0" })), () => reply(VALID)]);

    const result = await structuredCall(args(), { ...h.deps, onWarning });
    await Promise.resolve();
    const lines = stderr.mock.calls.map(([line]) => JSON.parse(String(line)) as { msg: string });

    expect(result.status).toBe("ok");
    expect(h.calls()).toBe(2);
    expect(lines.map((line) => line.msg)).toContain("llm.warning_sink_failed");
  });

  it("awaits pending warning sinks before it returns, so a ledger-failure charge lands inside the step", async () => {
    vi.spyOn(console, "error").mockImplementation(() => undefined);
    const h = harness([() => reply("nope"), () => reply(VALID)]);
    const landed: AiWarningCode[] = [];
    const slowSink = async (code: AiWarningCode): Promise<void> => {
      await new Promise((resolve) => setTimeout(resolve, 15));
      landed.push(code);
    };
    const onCall = async (): Promise<void> => {
      throw new Error("database unavailable");
    };

    await structuredCall(args(), { ...h.deps, onCall, onWarning: slowSink });

    expect(landed).toEqual([
      "llm.schema_repair",
      "llm.ledger_write_failed",
      "llm.ledger_write_failed",
    ]);
  });

  it("awaits pending warning sinks before it rethrows a failure", async () => {
    const h = harness([() => reply("nope")]);
    const landed: AiWarningCode[] = [];
    const slowSink = async (code: AiWarningCode): Promise<void> => {
      await new Promise((resolve) => setTimeout(resolve, 15));
      landed.push(code);
    };

    await expect(structuredCall(args(), { ...h.deps, onWarning: slowSink })).rejects.toThrow(
      UpstreamAiError,
    );
    expect(landed).toEqual(["llm.schema_repair"]);
  });

  it("echoes a long invalid reply in the repair prompt without splitting a surrogate pair", async () => {
    const long = `${"x".repeat(3_999)}😀${"y".repeat(50)}`;
    const h = harness([() => reply(long), () => reply(VALID)]);

    await structuredCall(args(), h.deps);
    const repair = h.prompts[1] as { prompt: { role: string; content: unknown }[] };
    const echo = repair.prompt.find((m) => m.role === "assistant");
    const text = JSON.stringify(echo?.content);

    expect(text).toContain("x😀");
    expect(text).not.toContain("yy");
  });

  it("subscribes to a thenable warning sink and logs its rejection without changing the outcome", async () => {
    // Arrange: a lazy write (like a query builder) that runs only once subscribed, then rejects.
    const stderr = vi.spyOn(console, "error").mockImplementation(() => undefined);
    const h = harness([() => reply("nope"), () => reply(VALID)]);
    const subscribed: AiWarningCode[] = [];
    const lazyWrite = (code: AiWarningCode) => ({
      then: (_resolve: unknown, reject: (error: unknown) => void): void => {
        subscribed.push(code);
        reject(new Error("job event write failed"));
      },
    });

    // Act
    const result = await structuredCall(args(), { ...h.deps, onWarning: lazyWrite });
    await new Promise((resolve) => setTimeout(resolve, 0));
    const lines = stderr.mock.calls.map(([line]) => JSON.parse(String(line)) as { msg: string });

    // Assert
    expect(result.status).toBe("repaired");
    expect(subscribed).toEqual(["llm.schema_repair"]);
    expect(lines.map((line) => line.msg)).toContain("llm.warning_sink_failed");
  });

  it("keeps prompt and completion text on records only with LOG_PROMPTS", async () => {
    const quiet = harness([() => reply(VALID)]);
    const loud = harness([() => reply(VALID)], {
      env: parseEnv({ ...LIVE_ENV, LOG_PROMPTS: "true" }),
    });

    await structuredCall(args(), quiet.deps);
    await structuredCall(args(), loud.deps);

    expect(quiet.records[0]).toMatchObject({ promptText: null, completionText: null });
    expect(loud.records[0]?.promptText).toContain("What do you do now?");
    expect(loud.records[0]?.completionText).toBe(VALID);
  });

  it("measures latency from the moment a limiter slot is granted", async () => {
    let clock = 0;
    const queued: Limiter = {
      current: 1,
      onRateLimited: () => undefined,
      run: async (task) => {
        clock += 5_000;
        return task();
      },
    };
    const answer: Script = () => {
      clock += 120;
      return reply(VALID);
    };
    const h = harness([answer], { limiter: queued, now: () => clock });

    await structuredCall(args(), h.deps);

    expect(h.records[0]?.latencyMs).toBe(120);
  });

  it("warns about an unknown model price once per client and model", async () => {
    const h = harness([() => reply(VALID)], { modelId: "mystery-model" });
    const warnings: AiWarningCode[] = [];
    const client = createAiClient({ ...h.deps, onWarning: (code) => void warnings.push(code) });

    await client.structured(args());
    await client.structured(args());

    expect(warnings).toEqual(["llm.unknown_price"]);
  });
});

describe("mock provider path", () => {
  const mockEnv = parseEnv({});
  const turnArgs = (): StructuredCallArgs<unknown, unknown> => ({
    ...(args() as unknown as StructuredCallArgs<unknown, unknown>),
    llmSchema: z.object({ summary: z.string() }),
    schema: z.object({ summary: z.string() }),
    normalize: (raw) => raw,
    purpose: "memory_summary",
    mockContext: { notes: ["Saw a launch post.", "Liked a review."] },
  });

  it("never builds a client, costs nothing and is deterministic", async () => {
    const records: LlmCallRecord[] = [];
    const client = createAiClient({ env: mockEnv, onCall: async (r) => void records.push(r) });

    const first = await client.structured(turnArgs());
    const second = await client.structured(turnArgs());

    expect(client.provider).toBe("mock");
    expect(first.value).toEqual({ summary: "Saw a launch post. Liked a review." });
    expect(second.value).toEqual(first.value);
    expect(records.map((r) => [r.provider, r.model, r.costUsd, r.latencyMs])).toEqual([
      ["mock", "mock", 0, 0],
      ["mock", "mock", 0, 0],
    ]);
    expect(records[0]?.cacheWriteTokens).toBeGreaterThan(0);
    expect(records[1]?.cacheReadTokens).toBe(records[0]?.cacheWriteTokens);
  });

  it("rejects a context that does not match contexts.ts with InternalError and writes no row", async () => {
    const records: LlmCallRecord[] = [];
    const client = createAiClient({ env: mockEnv, onCall: async (r) => void records.push(r) });

    const call = client.structured({
      ...turnArgs(),
      purpose: "kg_merge",
      mockContext: { pairs: null },
    });

    await expect(call).rejects.toThrow(InternalError);
    await expect(call).rejects.toThrow("mock context for kg_merge does not match contexts.ts");
    expect(records).toEqual([]);
  });
});
