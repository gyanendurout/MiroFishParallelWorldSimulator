// tests/integration/engine/ledger-failure.test.ts — G1 ruling: an unrecorded paid call becomes a warn job event AND a charge
import { afterAll, afterEach, beforeAll, describe, expect, it } from "vitest";

import { createRepositories, type Repositories } from "@/lib/db/repositories";
import { createTestDb, type TestDatabase } from "@/lib/db/test-db";
import { stepWarningSink, type WarningReport } from "@/lib/engine/ledger";
import { createLogger } from "@/lib/utils/logger";

import { makeRunFixture } from "../helpers/factories";

const log = createLogger("test");

describe("stepWarningSink (llm.ledger_write_failed, DATA_MODEL §4.21)", () => {
  let t: TestDatabase;
  let repos: Repositories;
  beforeAll(async () => {
    t = await createTestDb();
    repos = createRepositories(t.db);
  });
  afterEach(() => t.reset());
  afterAll(() => t.close());

  it("writes a warn event without the call's refs and charges the run, its group and its call count", async () => {
    const { scenario, world, group, runs } = await makeRunFixture(t.db);
    const runId = runs[0]?.id ?? "";
    const reports: WarningReport[] = [];
    const sink = stepWarningSink({ repos, log, report: async (r) => void reports.push(r) });
    await sink("llm.ledger_write_failed", {
      costUsd: 0.5, model: "claude-haiku-5-5", attempt: 1, errorMessage: "database unavailable",
      ref: { scenarioId: scenario.id, refType: "run", refId: runId, worldId: world.id, runId },
    });
    expect(reports).toEqual([{ code: "llm.ledger_write_failed", message: expect.any(String), data: { costUsd: 0.5, model: "claude-haiku-5-5", attempt: 1, errorMessage: "database unavailable" } }]);
    expect([await repos.runs.findById(runId), (await repos.runGroups.findById(group.id))?.costUsd]).toMatchObject([{ costUsd: 0.5, llmCallCount: 1 }, 0.5]);
    expect(await repos.llmCalls.sumByRun(runId)).toEqual({ costUsd: 0, calls: 0 }); // cost_usd >= Σ llm_calls
  });

  it("charges a world call to the world, and only reports a scenario-level call", async () => {
    const { scenario, world } = await makeRunFixture(t.db);
    const reports: WarningReport[] = [];
    const sink = stepWarningSink({ repos, log, report: async (r) => void reports.push(r) });
    const base = { costUsd: 0.25, model: "m", attempt: 2, errorMessage: "x" };
    await sink("llm.ledger_write_failed", { ...base, ref: { scenarioId: scenario.id, refType: "world", refId: world.id, worldId: world.id } });
    await sink("llm.ledger_write_failed", { ...base, ref: { scenarioId: scenario.id, refType: "scenario", refId: scenario.id } });
    expect([(await repos.worlds.findById(world.id))?.costUsd, reports.length]).toEqual([0.25, 2]);
  });

  it("retries the warning's own charge once when the database refuses it (review I3)", async () => {
    const { scenario, world } = await makeRunFixture(t.db);
    let calls = 0;
    const flaky: Repositories = {
      ...repos,
      transaction: async (fn) => {
        calls += 1;
        if (calls === 1) throw new Error("connection reset");
        return repos.transaction(fn);
      },
    };
    const sink = stepWarningSink({ repos: flaky, log, report: async () => undefined });
    await sink("llm.ledger_write_failed", { costUsd: 0.25, model: "m", attempt: 1, errorMessage: "x", ref: { scenarioId: scenario.id, refType: "world", refId: world.id, worldId: world.id } });
    expect([calls, (await repos.worlds.findById(world.id))?.costUsd]).toEqual([2, 0.25]);
  });

  it("ignores other warnings and a malformed ledger warning (no event, no charge)", async () => {
    const reports: WarningReport[] = [];
    const sink = stepWarningSink({ repos, log, report: async (r) => void reports.push(r) });
    await sink("llm.backoff", { attempt: 1 });
    await sink("llm.ledger_write_failed", { costUsd: "lots" });
    expect(reports).toEqual([]);
  });
});
