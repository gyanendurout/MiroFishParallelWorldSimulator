// tests/integration/runs/group-status.test.ts
import { afterAll, beforeAll, describe, expect, it } from "vitest";

import { cancelRunGroup, resumeRunGroup } from "@/lib/engine/runs/control";
import { computeGroupAggregate, recomputeGroupStatus } from "@/lib/engine/runs/group-status";
import { roundMetrics } from "@/tests/helpers/records";

import { createTestEngine, type TestEngine } from "../helpers/test-context";
import { createRunGroup, createWorldRow, seedScenario } from "../helpers/engine-factories";

describe("group aggregate and status (ENGINE §15, DM §8.3)", () => {
  let t: TestEngine;
  beforeAll(async () => {
    t = await createTestEngine();
  });
  afterAll(async () => t.close());

  async function settledRounds(runId: string, intent: number): Promise<void> {
    await t.ctx.repos.runRounds.insertPending(runId, [0, 1, 2].map((round) => ({ round, simStartMinute: 540 + 720 * round, hours: round === 0 ? 0 : 12 })));
    for (const round of [0, 1, 2]) {
      await t.ctx.repos.runRounds.update(runId, round, { status: "running" });
      await t.ctx.repos.runRounds.update(runId, round, { status: "settled", metrics: roundMetrics({ round, intentMean: intent }) });
    }
  }

  it("aggregates running replicas live, then only usable ones once terminal, and inserts one auto-report", async () => {
    const { scenario } = await seedScenario(t.ctx);
    const world = await createWorldRow(t.ctx, scenario.id, { size: 20, seed: 7 });
    const { group, runs } = await createRunGroup(t.ctx, { world, config: { replicas: 3 }, autoReport: true });
    const [r0, r1, r2] = runs;
    if (!r0 || !r1 || !r2) throw new Error("expected three runs");
    for (const [i, run] of runs.entries()) await settledRounds(run.id, 0.3 + 0.02 * i);

    await t.ctx.repos.runs.transition(r0.id, "running");
    expect(await recomputeGroupStatus(t.ctx, group.id)).toEqual({ status: "running", changed: true, reportId: null });
    expect((await computeGroupAggregate(t.ctx, group.id))?.replicasUsed).toBe(1);
    expect((await t.ctx.repos.runGroups.findById(group.id))?.startedAt).not.toBeNull();

    await t.ctx.repos.runs.transition(r0.id, "completed");
    await t.ctx.repos.runs.transition(r1.id, "running");
    await t.ctx.repos.runs.transition(r1.id, "completed_partial", { partialReason: "cost_cap" });
    await t.ctx.repos.runs.transition(r2.id, "running");
    await t.ctx.repos.runs.transition(r2.id, "failed");
    const done = await recomputeGroupStatus(t.ctx, group.id);
    expect([done.status, done.changed, done.reportId === null]).toEqual(["completed_partial", true, false]);
    const stored = await t.ctx.repos.runGroups.findById(group.id);
    expect([stored?.partialReason, stored?.aggregate?.replicasUsed, stored?.completedAt === null]).toEqual(["replicas_incomplete", 2, false]);
    expect(stored?.aggregate?.final.intentMean.median).toBeCloseTo(0.31, 12);
    const report = await t.ctx.repos.reports.findById(done.reportId ?? "");
    expect([report?.status, report?.template, report?.sections.length, report?.sections.every((s) => s.status === "pending")]).toEqual(["queued", "launch_pricing_memo", 12, true]);
    expect(await recomputeGroupStatus(t.ctx, group.id)).toEqual({ status: "completed_partial", changed: false, reportId: null });
    const events = await t.ctx.repos.jobEvents.list({ refType: "run_group", refId: group.id, limit: 20 });
    expect(events.map((e) => e.data)).toEqual([{ from: "queued", to: "running" }, { from: "running", to: "completed_partial" }]);
    expect((await t.ctx.repos.jobEvents.list({ refType: "report", refId: report?.id ?? "", limit: 5 })).map((e) => e.data)).toEqual([{ from: null, to: "queued" }]);
  });

  async function singleRun(autoReport: boolean) {
    const { scenario } = await seedScenario(t.ctx);
    const world = await createWorldRow(t.ctx, scenario.id, { size: 20, seed: 7 });
    const { group, runs } = await createRunGroup(t.ctx, { world, config: { replicas: 1 }, autoReport });
    const run = runs[0];
    if (!run) throw new Error("expected a run");
    await settledRounds(run.id, 0.4);
    return { group, run };
  }

  it("a group of completed replicas is completed with no partial reason, and autoReport=false inserts no report", async () => {
    const { group, run } = await singleRun(false);
    await t.ctx.repos.runs.transition(run.id, "running");
    await t.ctx.repos.runs.transition(run.id, "completed");
    expect(await recomputeGroupStatus(t.ctx, group.id)).toEqual({ status: "completed", changed: true, reportId: null });
    const stored = await t.ctx.repos.runGroups.findById(group.id);
    expect([stored?.partialReason, stored?.aggregate?.replicasUsed, stored?.completedAt === null, stored?.startedAt === null]).toEqual([null, 1, false, false]);
    expect(await t.ctx.repos.reports.listByScenario(group.scenarioId)).toEqual([]);
  });

  it("a failed or cancelled group has no aggregate and no auto-report", async () => {
    const { group, run } = await singleRun(true);
    await t.ctx.repos.runs.transition(run.id, "running");
    await t.ctx.repos.runs.transition(run.id, "failed");
    expect(await recomputeGroupStatus(t.ctx, group.id)).toEqual({ status: "failed", changed: true, reportId: null });
    const stored = await t.ctx.repos.runGroups.findById(group.id);
    expect([stored?.aggregate, stored?.completedAt === null]).toEqual([null, false]);
    expect(await computeGroupAggregate(t.ctx, group.id)).toBeNull();
  });

  it("a resumed group is reopened, and completing again inserts a fresh auto-report (D52)", async () => {
    const { group, run } = await singleRun(true);
    await t.ctx.repos.runs.transition(run.id, "running");
    await t.ctx.repos.runs.transition(run.id, "failed");
    await recomputeGroupStatus(t.ctx, group.id);
    await t.ctx.repos.runs.transition(run.id, "queued");
    expect(await recomputeGroupStatus(t.ctx, group.id)).toEqual({ status: "queued", changed: true, reportId: null });
    expect((await t.ctx.repos.runGroups.findById(group.id))?.completedAt).toBeNull();
    await t.ctx.repos.runs.transition(run.id, "running");
    await recomputeGroupStatus(t.ctx, group.id);
    await t.ctx.repos.runs.transition(run.id, "completed");
    const done = await recomputeGroupStatus(t.ctx, group.id);
    expect([done.status, done.reportId === null]).toEqual(["completed", false]);
    expect((await t.ctx.repos.reports.listByScenario(group.scenarioId)).length).toBe(1);
  });

  it("queues no second auto-report after cancel → resume → complete of a partly completed group (G7 ruling)", async () => {
    const { scenario } = await seedScenario(t.ctx);
    const world = await createWorldRow(t.ctx, scenario.id, { size: 20, seed: 7 });
    const { group, runs } = await createRunGroup(t.ctx, { world, config: { replicas: 2 }, autoReport: true });
    const [done, open] = runs;
    if (!done || !open) throw new Error("expected two runs");
    for (const run of runs) await settledRounds(run.id, 0.4);
    await t.ctx.repos.runs.transition(done.id, "running");
    await t.ctx.repos.runs.transition(done.id, "completed");
    await t.ctx.repos.runs.transition(open.id, "running");
    await recomputeGroupStatus(t.ctx, group.id);
    expect((await cancelRunGroup(t.ctx, group.id)).status).toBe("completed_partial");
    expect((await t.ctx.repos.reports.listByScenario(group.scenarioId)).map((r) => r.status)).toEqual(["queued"]);
    await resumeRunGroup(t.ctx, group.id);
    await t.ctx.repos.runs.transition(open.id, "running");
    await recomputeGroupStatus(t.ctx, group.id);
    await t.ctx.repos.runs.transition(open.id, "completed");
    const finished = await recomputeGroupStatus(t.ctx, group.id);
    expect([finished.status, finished.changed, finished.reportId]).toEqual(["completed", true, null]);
    expect((await t.ctx.repos.reports.listByScenario(group.scenarioId)).length).toBe(1);
  });

  it("does not stamp startedAt on a group cancelled before any replica ran", async () => {
    const { group, run } = await singleRun(true);
    await t.ctx.repos.runs.transition(run.id, "cancelled");
    expect(await recomputeGroupStatus(t.ctx, group.id)).toEqual({ status: "cancelled", changed: true, reportId: null });
    const stored = await t.ctx.repos.runGroups.findById(group.id);
    expect([stored?.startedAt, stored?.completedAt === null]).toEqual([null, false]);
  });

  it("rejects an unknown group", async () => {
    await expect(computeGroupAggregate(t.ctx, "00000000-0000-7000-8000-000000000000")).rejects.toMatchObject({ code: "NOT_FOUND" });
  });
});
