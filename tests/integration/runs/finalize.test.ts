import { afterAll, beforeAll, describe, expect, it } from "vitest";

import { failRun, finalizeRunStep } from "@/lib/engine/runs/finalize";


import { replicaSetup } from "../helpers/canonical";
import { completeReplica, runReplica } from "../helpers/run-replica";
import { createTestEngine, type TestEngine } from "../helpers/test-context";

describe("finalize and failure (DM §8.3, §9)", () => {
  it("completes the run with a digest that is identical on a fresh database", async () => {
    const digests: string[] = [];
    for (const attempt of [0, 1]) {
      const t = await createTestEngine();
      const { runId, groupId } = await replicaSetup(t.ctx);
      const done = await completeReplica(t.ctx, runId);
      const run = await t.ctx.repos.runs.findById(runId);
      expect([done.finalize?.status, run?.status, run?.currentRound, run?.digest?.length, run?.progress.phase]).toEqual(["completed", "completed", 3, 64, "done"]);
      expect((await t.ctx.repos.runGroups.findById(groupId))?.status).toBe("completed");
      expect(run?.costUsd).toBe((await t.ctx.repos.llmCalls.sumByRun(runId)).costUsd);
      digests.push(run?.digest ?? `missing-${attempt}`);
      await t.close();
    }
    expect(digests[0]).toBe(digests[1]);
  });

  it("marks a run failed with ErrorInfo and recomputes the group (the driver writes the error event)", async () => {
    const t = await createTestEngine();
    const { runId, groupId } = await replicaSetup(t.ctx);
    await expect(completeReplica(t.ctx, runId, { failBefore: "round-02-events" })).rejects.toThrow("injected failure");
    await failRun(t.ctx, { runId, error: { code: "INTERNAL", message: "boom" } });
    const run = await t.ctx.repos.runs.findById(runId);
    expect([run?.status, run?.error?.code, run?.currentRound, run?.progress.phase]).toEqual(["failed", "INTERNAL", 1, "failed"]);
    expect((await t.ctx.repos.runGroups.findById(groupId))?.status).toBe("failed");
    const events = await t.ctx.repos.jobEvents.list({ refType: "run", refId: runId, limit: 50 });
    expect(events.filter((e) => e.code === "run.status").map((e) => e.data)).toEqual([{ from: "queued", to: "running" }, { from: "running", to: "failed" }]);
    expect(events.some((e) => e.code === "error")).toBe(false);
    await t.close();
  });
});

describe("finalize is idempotent and race-safe (DM §8.3)", () => {
  let t: TestEngine;
  beforeAll(async () => {
    t = await createTestEngine();
  });
  afterAll(async () => t.close());

  it("a second finalize or a late failRun changes nothing and queues one auto-report", async () => {
    const { runId, groupId } = await replicaSetup(t.ctx, { autoReport: true });
    const done = await completeReplica(t.ctx, runId);
    const before = await t.ctx.repos.runs.findById(runId);
    const again = await finalizeRunStep(t.ctx, { runId, stop: null });
    expect([again.summary.status, again.summary.digest, again.summary.reportId]).toEqual(["completed", before?.digest, done.finalize?.reportId]); // the retry still hands over the queued auto-report
    await failRun(t.ctx, { runId, error: { code: "INTERNAL", message: "late" } });
    expect(await t.ctx.repos.runs.findById(runId)).toEqual(before);
    expect([done.finalize?.status, done.finalize?.reportId === null]).toEqual(["completed", false]);
    const reports = await t.ctx.repos.reports.listByScenario(before?.scenarioId ?? "");
    expect(reports.filter((r) => r.runGroupId === groupId)).toHaveLength(1);
  });

  it("maps a stop to completed_partial with its reason and the last settled round", async () => {
    const { runId } = await replicaSetup(t.ctx);
    const trace = await runReplica(t.ctx, runId);
    expect(trace.stop).toBeNull();
    const out = await finalizeRunStep(t.ctx, { runId, stop: "step_budget" });
    const run = await t.ctx.repos.runs.findById(runId);
    expect([out.summary.status, run?.status, run?.partialReason, run?.currentRound, run?.progress.message]).toEqual(["completed_partial", "completed_partial", "step_budget", 3, "Stopped early: step_budget"]);
  });

  it("leaves a cancelled replica cancelled, even when the finalize step read it as running before the cancel landed", async () => {
    const { runId } = await replicaSetup(t.ctx);
    await runReplica(t.ctx, runId);
    await t.ctx.repos.runs.transition(runId, "cancelled", { cancelRequested: true, completedAt: t.ctx.clock.now() });
    const stale = await t.ctx.repos.runs.findById(runId);
    let reads = 0; // only the first read is stale
    const lagging = { ...t.ctx, repos: { ...t.ctx.repos, runs: { ...t.ctx.repos.runs, findById: async (id: string) => (reads++ === 0 && stale ? { ...stale, status: "running" as const, cancelRequested: false } : t.ctx.repos.runs.findById(id)) } } };
    const out = await finalizeRunStep(lagging, { runId, stop: null });
    expect([out.summary.status, (await t.ctx.repos.runs.findById(runId))?.status]).toEqual(["cancelled", "cancelled"]);
  });

  it("fails a replica that died before init started it (queued) instead of leaving it stuck", async () => {
    const { runId, groupId } = await replicaSetup(t.ctx);
    await failRun(t.ctx, { runId, error: { code: "INTERNAL", message: "init died" } });
    expect([(await t.ctx.repos.runs.findById(runId))?.status, (await t.ctx.repos.runGroups.findById(groupId))?.status]).toEqual(["failed", "failed"]);
  });
});
