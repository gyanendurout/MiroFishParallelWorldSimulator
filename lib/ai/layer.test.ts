import { describe, expect, it, vi } from "vitest";

import { parseEnv } from "@/lib/config/env";
import { InternalError } from "@/lib/utils/errors";
import type { Logger } from "@/lib/utils/logger";

import { PROMPT_LOG_MAX_CHARS, createLlmCallRecorder, toLlmCallRow } from "./calls";
import {
  createModelResolver,
  createSdkWarningLogger,
  providerOptionsFor,
  toSystemMessages,
} from "./provider";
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

  it("keeps a record without prompt text (LOG_PROMPTS off when it was made) without text", () => {
    const row = toLlmCallRow({ ...record, promptText: null, completionText: null }, true);

    expect(row).toMatchObject({ promptText: null, completionText: null });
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

describe("provider registry", () => {
  it("never builds a client in mock mode", () => {
    const resolver = createModelResolver(parseEnv({}));

    expect(resolver.modelId("agent")).toBe("mock");
    expect(() => resolver.languageModel("mock")).toThrow(InternalError);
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

describe("AI SDK warnings (ENGINE.md section 0.4)", () => {
  it("go to the logger, each distinct warning once", () => {
    const warn = vi.fn<Logger["warn"]>();
    const logWarnings = createSdkWarningLogger({
      debug: vi.fn(),
      info: vi.fn(),
      warn,
      error: vi.fn(),
    });
    const unsupported = { type: "unsupported" as const, feature: "temperature" };
    const scope = { provider: "anthropic", model: "claude-haiku-5-5" };

    logWarnings({ warnings: [unsupported], ...scope });
    logWarnings({ warnings: [unsupported, unsupported], ...scope });
    logWarnings({ warnings: [{ type: "other" as const, message: "slow" }] });

    expect(warn).toHaveBeenCalledTimes(2);
    expect(warn).toHaveBeenCalledWith("ai_sdk.warning", { ...scope, warning: unsupported });
  });

  it("are routed through the global hook the AI SDK reads", () => {
    expect(globalThis.AI_SDK_LOG_WARNINGS).toBeTypeOf("function");
  });
});
