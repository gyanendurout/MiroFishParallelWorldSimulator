import { describe, expect, it } from "vitest";

import { parseEnv } from "@/lib/config/env";

import { PROMPT_LOG_MAX_CHARS, createLlmCallRecorder, toLlmCallRow } from "./calls";
import { LIMITER_RAMP_MS, createLimiter } from "./concurrency";
import { createModelResolver, providerOptionsFor, toSystemMessages } from "./provider";
import { backoffMs, classifyError } from "./retry";
import type { LlmCallRecord, LlmCallRow } from "./types";

const record: LlmCallRecord = {
  ref: { scenarioId: "s", refType: "run", refId: "r", runId: "r" },
  stepId: "round-01-batch-01",
  role: "agent",
  purpose: "agent_turn",
  provider: "anthropic",
  model: "claude-haiku-5-5",
  promptVersion: "agent-turn@1",
  attempt: 1,
  status: "ok",
  inputTokens: 1,
  cacheReadTokens: 0,
  cacheWriteTokens: 0,
  outputTokens: 1,
  reasoningTokens: null,
  costUsd: 0,
  latencyMs: 5,
  finishReason: "stop",
  errorCode: null,
  promptText: "p".repeat(40_000),
  completionText: "{}",
};

describe("llm_calls rows (lib/ai/calls.ts)", () => {
  it("stores prompt text only with LOG_PROMPTS, truncated to 32,000 characters", () => {
    expect(toLlmCallRow(record, false)).toMatchObject({
      promptText: null,
      completionText: null,
      runId: "r",
      worldId: null,
    });
    expect(toLlmCallRow(record, true).promptText).toHaveLength(PROMPT_LOG_MAX_CHARS);
  });

  it("inserts one row per attempt through the injected sink", async () => {
    const rows: LlmCallRow[] = [];
    const onCall = createLlmCallRecorder(
      { insert: async (batch) => void rows.push(...batch) },
      { logPrompts: false },
    );

    await onCall(record);

    expect(rows).toEqual([
      expect.objectContaining({ scenarioId: "s", refType: "run", status: "ok" }),
    ]);
  });
});

describe("adaptive limiter (ENGINE.md section 16.5)", () => {
  it("starts at 4, halves on a rate limit and doubles after 10 calm seconds", async () => {
    let clock = 0;
    const limiter = createLimiter({ limit: 12, now: () => clock });

    expect(limiter.current).toBe(4);
    limiter.onRateLimited();
    expect(limiter.current).toBe(2);
    clock += LIMITER_RAMP_MS;
    await limiter.run(async () => undefined);
    expect(limiter.current).toBe(4);
  });

  it("never runs more tasks at once than allowed", async () => {
    const limiter = createLimiter({ limit: 2, now: () => 0 });
    let running = 0;
    let peak = 0;
    const task = async () => {
      running += 1;
      peak = Math.max(peak, running);
      await new Promise((resolve) => setTimeout(resolve, 5));
      running -= 1;
    };

    await Promise.all(Array.from({ length: 6 }, () => limiter.run(task)));

    expect(peak).toBe(2);
  });
});

describe("retry policy", () => {
  it("backs off exponentially with jitter, capped at 30 s", () => {
    expect(backoffMs(0, () => 0.5)).toBe(1_000);
    expect(backoffMs(2, () => 0)).toBe(2_000);
    expect(backoffMs(10, () => 0.999)).toBeLessThan(45_000);
  });

  it("treats timeouts as retryable and unknown errors as final", () => {
    expect(classifyError(new DOMException("t", "TimeoutError"))).toMatchObject({
      retryable: true,
      code: "timeout",
    });
    expect(classifyError(new Error("x"))).toMatchObject({
      retryable: false,
      code: "provider_error",
    });
  });
});

describe("provider registry", () => {
  it("never builds a client in mock mode", () => {
    const resolver = createModelResolver(parseEnv({}));

    expect(resolver.modelId("agent")).toBe("mock");
    expect(() => resolver.languageModel("mock")).toThrow(/mock provider/);
  });

  it("resolves role models lazily for a real provider (no network at construction)", () => {
    const resolver = createModelResolver(parseEnv({ ANTHROPIC_API_KEY: "test-key" }));

    expect(resolver.modelId("analyst")).toBe("claude-sonnet-5-5");
    expect(resolver.languageModel("claude-sonnet-5-5")).toMatchObject({
      modelId: "claude-sonnet-5-5",
    });
  });

  it("adds Anthropic options only for Anthropic", () => {
    expect(providerOptionsFor("anthropic", "narratives", "claude-sonnet-5-5")).toEqual({
      anthropic: { effort: "medium", structuredOutputMode: "outputFormat" },
    });
    expect(providerOptionsFor("openai", "narratives", "gpt-5")).toBeUndefined();
    expect(toSystemMessages([{ text: "a", cache: true }], "openai")).toEqual([
      { role: "system", content: "a" },
    ]);
  });
});
