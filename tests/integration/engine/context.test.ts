// tests/integration/engine/context.test.ts
import { afterAll, afterEach, beforeAll, describe, expect, it } from "vitest";

import { mockSeedKey, type MemorySummaryMock } from "@/lib/ai/mock";
import type { AiClient } from "@/lib/ai/types";
import { buildEngineContext } from "@/lib/engine/context";
import {
  MemorySummaryLLMSchema,
  MemorySummarySchema,
  normalizeMemorySummary,
} from "@/lib/engine/schemas";

import { makeRunFixture } from "../helpers/factories";
import { createTestEngine, TEST_CLOCK_ISO, type TestEngine } from "../helpers/test-context";

describe("buildEngineContext", () => {
  let t: TestEngine;
  beforeAll(async () => {
    t = await createTestEngine();
  });
  afterEach(() => t.reset());
  afterAll(() => t.close());

  it("wires repositories, the mock AI client, a fixed clock, the env and limits", () => {
    expect([
      t.ctx.ai.provider,
      t.ctx.clock.now().toISOString(),
      t.ctx.limits.maxAgents,
      t.ctx.env.AI_PROVIDER,
      t.ctx.signal.aborted,
    ]).toEqual(["mock", TEST_CLOCK_ISO, 300, "mock", false]);
  });

  it("records every mock call in llm_calls with provider mock and cost 0, counted on the run", async () => {
    const { scenario, runs } = await makeRunFixture(t.db);
    const runId = runs[0]?.id ?? "";
    const mockContext: MemorySummaryMock = { notes: ["Grit wore off after two weeks."] };
    const result = await t.ctx.ai.structured({
      purpose: "memory_summary",
      llmSchema: MemorySummaryLLMSchema,
      schema: MemorySummarySchema,
      normalize: normalizeMemorySummary,
      instructions: [{ text: "sys", cache: false }],
      prompt: "hi",
      maxOutputTokens: 300,
      temperature: 0.3,
      promptVersion: "test@1",
      mockContext,
      mockSeedKey: mockSeedKey(1, "memory_summary", 0, 0),
      ref: { scenarioId: scenario.id, refType: "run", refId: runId, runId },
    });
    expect([result.status, result.value.summary.length > 0]).toEqual(["ok", true]);
    expect(await t.ctx.repos.llmCalls.sumByRun(runId)).toEqual({ costUsd: 0, calls: 1 });
    expect(await t.ctx.repos.runs.findById(runId)).toMatchObject({ costUsd: 0, llmCallCount: 1 });
  });

  it("prices calls with usdPerCall (cost-cap tests) and charges the run in the ledger's transaction (D49)", async () => {
    const priced = await createTestEngine({ usdPerCall: 0.25 });
    const { scenario, group, runs } = await makeRunFixture(priced.db);
    const runId = runs[0]?.id ?? "";
    await priced.ctx.ai.structured({
      purpose: "memory_summary",
      llmSchema: MemorySummaryLLMSchema,
      schema: MemorySummarySchema,
      normalize: normalizeMemorySummary,
      instructions: [],
      prompt: "hi",
      maxOutputTokens: 300,
      temperature: 0.3,
      promptVersion: "test@1",
      mockContext: { notes: ["x"] } satisfies MemorySummaryMock,
      mockSeedKey: mockSeedKey(1, "memory_summary", 0, 1),
      ref: { scenarioId: scenario.id, refType: "run", refId: runId, runId },
    });
    expect(await priced.ctx.repos.llmCalls.sumByRun(runId)).toEqual({ costUsd: 0.25, calls: 1 });
    expect(await priced.ctx.repos.runs.findById(runId)).toMatchObject({
      costUsd: 0.25,
      llmCallCount: 1,
    });
    expect((await priced.ctx.repos.runGroups.findById(group.id))?.costUsd).toBe(0.25);
    await priced.close();
  });

  it("passes the context's step signal to every ctx.ai call that omits one (G1 review)", async () => {
    const step = new AbortController();
    const seen: (AbortSignal | undefined)[] = [];
    const recording: AiClient = {
      provider: "mock",
      structured: (args) => {
        seen.push(args.signal);
        return t.ctx.ai.structured(args);
      },
    };
    const ctx = buildEngineContext({ db: t.db, ai: recording, signal: step.signal });
    const { scenario, runs } = await makeRunFixture(t.db);
    const runId = runs[0]?.id ?? "";
    await ctx.ai.structured({
      purpose: "memory_summary",
      llmSchema: MemorySummaryLLMSchema,
      schema: MemorySummarySchema,
      normalize: normalizeMemorySummary,
      instructions: [],
      prompt: "hi",
      maxOutputTokens: 300,
      temperature: 0.3,
      promptVersion: "test@1",
      mockContext: { notes: ["x"] } satisfies MemorySummaryMock,
      mockSeedKey: mockSeedKey(1, "memory_summary", 0, 2),
      ref: { scenarioId: scenario.id, refType: "run", refId: runId, runId },
    });
    expect(seen).toEqual([step.signal]);
  });
});
