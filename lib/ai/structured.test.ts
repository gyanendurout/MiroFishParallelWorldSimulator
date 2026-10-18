import { APICallError } from "ai";
import { MockLanguageModelV4 } from "ai/test";
import { describe, expect, it } from "vitest";
import { z } from "zod";

import { parseEnv } from "@/lib/config/env";
import { UpstreamAiError } from "@/lib/utils/errors";

import type { ModelResolver } from "./provider";
import {
  createAiClient,
  structuredCall,
  type AiClientDeps,
  type AiWarningCode,
} from "./structured";
import type { LlmCallRecord, StructuredCallArgs } from "./types";

const WireSchema = z.object({ answer: z.string(), score: z.number() });
const StrictSchema = z.object({ answer: z.string().min(1), score: z.number().min(0).max(1) });
type Wire = z.infer<typeof WireSchema>;

const usage = {
  inputTokens: { total: 1_000, noCache: 100, cacheRead: 900, cacheWrite: undefined },
  outputTokens: { total: 50, text: 50, reasoning: undefined },
};
const reply = (text: string) => ({
  content: [{ type: "text" as const, text }],
  finishReason: { unified: "stop" as const, raw: "end_turn" },
  usage,
  warnings: [],
});

function harness(
  responses: Array<() => ReturnType<typeof reply>>,
  env = parseEnv({ AI_PROVIDER: "anthropic", ANTHROPIC_API_KEY: "test-key" }),
) {
  const prompts: unknown[] = [];
  let call = 0;
  const model = new MockLanguageModelV4({
    doGenerate: async (options) => {
      prompts.push(options);
      const next = responses[Math.min(call, responses.length - 1)];
      call += 1;
      if (!next) throw new Error("no scripted response");
      return next();
    },
  });
  const models: ModelResolver = {
    provider: "anthropic",
    modelId: () => "claude-haiku-5-5",
    languageModel: () => model,
  };
  const records: LlmCallRecord[] = [];
  const warnings: AiWarningCode[] = [];
  const deps: AiClientDeps = {
    env,
    models,
    onCall: async (record) => void records.push(record),
    onWarning: (code) => void warnings.push(code),
    sleep: async () => undefined,
    random: () => 0.5,
  };
  return { deps, prompts, records, warnings, calls: () => call };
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

describe("structuredCall", () => {
  it("returns the validated value and records usage, cost and status ok", async () => {
    const h = harness([() => reply(JSON.stringify({ answer: "post", score: 0.4 }))]);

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

  it("sends explicit maxOutputTokens, cache breakpoints and low effort for agent turns", async () => {
    const h = harness([() => reply(JSON.stringify({ answer: "post", score: 0.4 }))]);

    await structuredCall(args(), h.deps);
    const sent = h.prompts[0] as {
      maxOutputTokens: number;
      prompt: Array<{ role: string; providerOptions?: unknown }>;
      providerOptions: unknown;
    };

    expect(sent.maxOutputTokens).toBe(700);
    expect(sent.prompt[0]).toMatchObject({
      role: "system",
      providerOptions: { anthropic: { cacheControl: { type: "ephemeral" } } },
    });
    expect(sent.providerOptions).toEqual({
      anthropic: { effort: "low", structuredOutputMode: "outputFormat" },
    });
  });

  it("repairs once after invalid JSON, at a lower temperature, and reports status repaired", async () => {
    const h = harness([
      () => reply("not json"),
      () => reply(JSON.stringify({ answer: "post", score: 0.4 })),
    ]);

    const result = await structuredCall(args(), h.deps);
    const repairCall = h.prompts[1] as {
      temperature: number;
      prompt: Array<{ role: string; content: unknown }>;
    };

    expect(result.status).toBe("repaired");
    expect(h.records.map((r) => [r.attempt, r.status, r.errorCode])).toEqual([
      [1, "repaired", "schema_invalid"],
      [2, "repaired", null],
    ]);
    expect(repairCall.temperature).toBe(0.3);
    expect(JSON.stringify(repairCall.prompt.at(-1))).toContain("did not match the required format");
    expect(h.warnings).toEqual(["llm.schema_repair"]);
  });

  it("repairs when the strict schema rejects the normalised value", async () => {
    const h = harness([
      () => reply(JSON.stringify({ answer: "", score: 3 })),
      () => reply(JSON.stringify({ answer: "ok", score: 1 })),
    ]);

    expect((await structuredCall(args(), h.deps)).status).toBe("repaired");
  });

  it("uses the fallback when both attempts fail", async () => {
    const h = harness([() => reply("nope")]);

    const result = await structuredCall(
      args({ fallback: () => ({ answer: "none", score: 0 }) }),
      h.deps,
    );

    expect(result).toMatchObject({ status: "fallback", value: { answer: "none", score: 0 } });
    expect(h.records.map((r) => r.status)).toEqual(["fallback", "fallback"]);
    expect(h.warnings).toEqual(["llm.schema_repair", "llm.fallback"]);
  });

  it("throws UpstreamAiError (502 output_invalid) and records failed attempts when there is no fallback", async () => {
    const h = harness([() => reply("nope")]);

    await expect(structuredCall(args(), h.deps)).rejects.toSatisfy(
      (error) => error instanceof UpstreamAiError && error.status === 502,
    );
    expect(h.records.map((r) => r.status)).toEqual(["failed", "failed"]);
  });

  it("retries 429 twice with backoff, halving the limiter, then succeeds", async () => {
    const rateLimited = () => {
      throw new APICallError({
        message: "rate limited",
        url: "https://api",
        requestBodyValues: {},
        statusCode: 429,
        responseHeaders: { "retry-after": "0" },
        isRetryable: true,
      });
    };
    const h = harness([
      rateLimited,
      rateLimited,
      () => reply(JSON.stringify({ answer: "post", score: 0.4 })),
    ]);

    const result = await structuredCall(args(), h.deps);

    expect(result.status).toBe("ok");
    expect(h.calls()).toBe(3);
    expect(h.warnings).toEqual(["llm.backoff", "llm.backoff"]);
  });

  it("does not retry or repair a non-retryable provider error", async () => {
    const badRequest = () => {
      throw new APICallError({
        message: "bad request",
        url: "https://api",
        requestBodyValues: {},
        statusCode: 400,
        isRetryable: false,
      });
    };
    const h = harness([badRequest]);

    await expect(structuredCall(args(), h.deps)).rejects.toMatchObject({
      code: "UPSTREAM_AI",
      status: 502,
      details: { provider: "anthropic", reason: "provider_error" },
    });
    expect(h.calls()).toBe(1);
    expect(h.records).toEqual([
      expect.objectContaining({ status: "failed", errorCode: "provider_error" }),
    ]);
  });

  it("refuses a call without an explicit maxOutputTokens (FR-COST-08)", async () => {
    const h = harness([() => reply("{}")]);

    await expect(structuredCall(args({ maxOutputTokens: 0 }), h.deps)).rejects.toThrow(
      /maxOutputTokens/,
    );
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
});
