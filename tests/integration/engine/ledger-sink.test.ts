// tests/integration/engine/ledger-sink.test.ts — D49: each attempt row and its owner's charge commit together
import { afterAll, afterEach, beforeAll, describe, expect, it } from "vitest";

import type { LlmCallRow } from "@/lib/ai/types";
import { createRepositories, type Repositories } from "@/lib/db/repositories";
import { createTestDb, type TestDatabase } from "@/lib/db/test-db";
import { ledgerSink } from "@/lib/engine/context";

import { makeRunFixture } from "../helpers/factories";

function ledgerRow(
  overrides: Partial<LlmCallRow> & Pick<LlmCallRow, "scenarioId" | "refType" | "refId">,
): LlmCallRow {
  return {
    worldId: null,
    runId: null,
    reportId: null,
    interviewId: null,
    stepId: "population-spec",
    role: "analyst",
    purpose: "population_spec",
    provider: "anthropic",
    model: "claude-sonnet-5-5",
    promptVersion: "population-spec@1",
    attempt: 1,
    status: "ok",
    inputTokens: 1_000,
    cacheReadTokens: 0,
    cacheWriteTokens: 0,
    outputTokens: 500,
    reasoningTokens: null,
    costUsd: 0.25,
    latencyMs: 10,
    finishReason: "stop",
    errorCode: null,
    promptText: null,
    completionText: null,
    ...overrides,
  };
}

describe("ledgerSink (D49)", () => {
  let t: TestDatabase;
  let repos: Repositories;
  beforeAll(async () => {
    t = await createTestDb();
    repos = createRepositories(t.db);
  });
  afterEach(() => t.reset());
  afterAll(() => t.close());

  it("charges a world row to the world and to no run", async () => {
    const { scenario, world, runs } = await makeRunFixture(t.db);
    await ledgerSink(repos).insert([
      ledgerRow({ scenarioId: scenario.id, refType: "world", refId: world.id, worldId: world.id }),
    ]);
    expect([
      (await repos.worlds.findById(world.id))?.costUsd,
      (await repos.runs.findById(runs[0]?.id ?? ""))?.costUsd,
      await repos.llmCalls.sumByRef({ refType: "world", refId: world.id }),
    ]).toEqual([0.25, 0, { costUsd: 0.25, calls: 1 }]);
  });

  it("keeps a scenario row in the ledger without charging a world or run (read back with sumByRef)", async () => {
    const { scenario, world } = await makeRunFixture(t.db);
    await ledgerSink(repos).insert([
      ledgerRow({
        scenarioId: scenario.id,
        refType: "scenario",
        refId: scenario.id,
        stepId: "extract-batch-01",
      }),
    ]);
    expect([
      await repos.llmCalls.sumByRef({
        refType: "scenario",
        refId: scenario.id,
        stepPrefix: "extract-",
      }),
      (await repos.worlds.findById(world.id))?.costUsd,
    ]).toEqual([{ costUsd: 0.25, calls: 1 }, 0]);
  });

  it("charges both attempts of a failed batch call to the run and its group", async () => {
    const { scenario, group, runs } = await makeRunFixture(t.db);
    const runId = runs[0]?.id ?? "";
    const attempt = (n: 1 | 2, costUsd: number): LlmCallRow =>
      ledgerRow({
        scenarioId: scenario.id,
        refType: "run",
        refId: runId,
        runId,
        stepId: "round-01-batch-01",
        role: "agent",
        purpose: "agent_turn",
        attempt: n,
        status: "failed",
        errorCode: "schema_invalid",
        costUsd,
      });
    await ledgerSink(repos).insert([attempt(1, 0.125), attempt(2, 0.25)]);
    expect([
      await repos.runs.findById(runId),
      (await repos.runGroups.findById(group.id))?.costUsd,
      (await repos.runs.findById(runs[1]?.id ?? ""))?.costUsd,
    ]).toMatchObject([{ costUsd: 0.375, llmCallCount: 2 }, 0.375, 0]);
  });

  it("commits nothing when a charge is refused", async () => {
    const { scenario, world } = await makeRunFixture(t.db);
    const row = ledgerRow({
      scenarioId: scenario.id,
      refType: "world",
      refId: world.id,
      worldId: world.id,
    });
    await expect(ledgerSink(repos).insert([row, { ...row, costUsd: -1 }])).rejects.toThrow();
    expect([
      await repos.llmCalls.sumByRef({ refType: "world", refId: world.id }),
      (await repos.worlds.findById(world.id))?.costUsd,
    ]).toEqual([{ costUsd: 0, calls: 0 }, 0]);
  });
});
