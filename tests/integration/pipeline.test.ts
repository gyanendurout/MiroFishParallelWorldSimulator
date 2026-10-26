// tests/integration/pipeline.test.ts — ENGINE §21.2 and TESTING §7: the canonical mock pipeline and its invariants
import { afterAll, beforeAll, describe, expect, it } from "vitest";

import { answerInterview, resumeRunGroup, type EngineContext } from "@/lib/engine";
import { runDigest } from "@/lib/engine/runs/digest";
import type { JobRefType } from "@/lib/engine/schemas";
import { dispatchQueuedRuns } from "@/lib/jobs/dispatch";
import { MOCK_MODE_LABEL, SYNTHETIC_EVIDENCE_LABEL } from "@/lib/templates";

import { canonicalReport, runPanelJob, runPipeline, type PipelineResult } from "./helpers/canonical";
import { stepLog } from "./helpers/jobs";
import { createTestEngine, type TestEngine } from "./helpers/test-context";

/** Invariant 5: one batch per round (≤ 12 active agents), narratives only at the final round. */
const REPLICA_STEPS = ["init", ...[1, 2, 3].flatMap((r) => [`round-0${r}-events`, `round-0${r}-batch-01`, `round-0${r}-settle`]), "round-03-narratives", "finalize"];
type Ref = readonly [JobRefType, string];

async function errorEvents(ctx: EngineContext, refs: readonly Ref[]): Promise<number> {
  const lists = await Promise.all(refs.map(([refType, refId]) => ctx.repos.jobEvents.list({ refType, refId, limit: 1000 })));
  return lists.flat().filter((e) => e.level === "error").length;
}

async function statesOf(ctx: EngineContext, runId: string) {
  return (await Promise.all([0, 1, 2, 3].map((r) => ctx.repos.agentStates.listByRound(runId, r)))).flat();
}

async function rowCounts(ctx: EngineContext, p: PipelineResult): Promise<number[]> {
  const counts = p.runIds.map(async (runId) => [(await statesOf(ctx, runId)).length, (await ctx.repos.posts.listInRounds({ worldId: p.worldId, runId, fromRound: 0, toRound: 3 })).length]);
  return (await Promise.all(counts)).flat();
}

const digests = async (ctx: EngineContext, ids: readonly string[]) => Promise.all(ids.map(async (id) => (await ctx.repos.runs.findById(id))?.digest ?? null));

// Three full pipelines (baseline, fresh database, resume) on one machine: far above the 120 s default per test.
describe("canonical mock pipeline (ENGINE §21.2, TESTING §7)", { timeout: 300_000 }, () => {
  let t: TestEngine;
  let p: PipelineResult;
  let pipelineMs = 0;
  beforeAll(async () => {
    t = await createTestEngine();
    const started = performance.now();
    p = await runPipeline(t);
    pipelineMs = performance.now() - started;
  }, 300_000);
  afterAll(async () => t.close());

  it("1. finishes every aggregate without an error job event", async () => {
    const [scenario, world, group, runs, reports, agents] = await Promise.all([
      t.ctx.repos.scenarios.findById(p.scenarioId), t.ctx.repos.worlds.findById(p.worldId), t.ctx.repos.runGroups.findById(p.groupId),
      t.ctx.repos.runs.listByGroup(p.groupId), t.ctx.repos.reports.listByScenario(p.scenarioId), t.ctx.repos.agents.listByWorld(p.worldId),
    ]);
    expect([scenario?.status, world?.status, group?.status, runs.map((r) => r.status), reports.map((r) => r.status)]).toEqual(["ready", "ready", "completed", ["completed", "completed"], ["ready"]]);
    expect([agents.filter((a) => a.actorRole === null).length, agents.filter((a) => a.actorRole !== null).length]).toEqual([12, 4]);
    const refs: Ref[] = [["scenario", p.scenarioId], ["world", p.worldId], ["run_group", p.groupId], ...p.runIds.map((id): Ref => ["run", id]), ...reports.map((r): Ref => ["report", r.id])];
    expect(await errorEvents(t.ctx, refs)).toBe(0);
  });

  it("2–3. settles rounds 0..3 with valid states, posts and events applied once", async () => {
    const runEvents = await t.ctx.repos.runEvents.listByGroup(p.groupId);
    for (const runId of p.runIds) {
      expect((await t.ctx.repos.runRounds.listRange(runId)).map((r) => [r.round, r.status, r.metrics !== null])).toEqual([0, 1, 2, 3].map((r) => [r, "settled", true]));
      expect(await t.ctx.repos.posts.listExposures(runId, { fromRound: 1, toRound: 3 })).toHaveLength(3 * 16);
      const states = await statesOf(t.ctx, runId);
      expect(states).toHaveLength(4 * 16);
      expect(states.every((s) => s.aware === s.awareness >= 0.5 && s.awareness >= 0 && s.awareness <= 1 && s.sentiment >= -1 && s.sentiment <= 1 && s.intent >= 0 && s.intent <= 1)).toBe(true);
      const paths = new Map<string, number[]>();
      for (const s of states.toSorted((a, b) => a.round - b.round)) paths.set(s.agentId, [...(paths.get(s.agentId) ?? []), s.awareness]);
      expect([...paths.values()].every((path) => path.every((v, i) => i === 0 || v >= (path[i - 1] ?? 0)))).toBe(true);
      const all = await t.ctx.repos.posts.listInRounds({ worldId: p.worldId, runId, fromRound: 0, toRound: 3 });
      const byId = new Map(all.map((x) => [x.id, x]));
      const posts = all.filter((x) => x.round >= 1);
      expect(posts.every((x) => (x.platform === "feed" ? x.content.length <= 280 : x.content.length <= 800))).toBe(true);
      expect(posts.filter((x) => x.kind === "reply").every((x) => x.rootPostId !== null && byId.has(x.rootPostId) && byId.get(x.parentPostId ?? "")?.authorAgentId !== x.authorAgentId)).toBe(true);
      expect((await t.ctx.repos.posts.listReactions(runId, { fromRound: 1, toRound: 3 })).every((r) => byId.get(r.postId)?.authorAgentId !== r.agentId)).toBe(true);
      expect(posts.filter((x) => x.kind === "event").map((x) => x.runEventId).toSorted()).toEqual(runEvents.map((e) => e.id).toSorted());
    }
  });

  it("4. records every call as mock and free, and the run's cost and call count match its ledger", async () => {
    for (const runId of p.runIds) {
      const calls = await t.ctx.repos.llmCalls.listByRun(runId);
      const run = await t.ctx.repos.runs.findById(runId);
      expect(calls.length).toBeGreaterThan(0);
      expect(calls.every((c) => c.provider === "mock" && c.costUsd === 0 && c.stepId !== null)).toBe(true);
      expect([run?.costUsd, run?.llmCallCount]).toEqual([calls.reduce((s, c) => s + c.costUsd, 0), calls.length]);
    }
  });

  it("5. logs the documented step names, each started and completed", async () => {
    for (const runId of p.runIds) expect([await stepLog(t, "run", runId, "step.started"), await stepLog(t, "run", runId, "step.completed")]).toEqual([REPLICA_STEPS, REPLICA_STEPS]);
  });

  it("8. caps the verdict, validates ≥ 10 quotes and writes the labels", async () => {
    const [report] = await t.ctx.repos.reports.listByScenario(p.scenarioId);
    expect(["conditional_go", "limited_release", "no_go"]).toContain(report?.verdict?.value);
    expect(report?.audit?.citations.kept).toBeGreaterThanOrEqual(10);
    expect(report?.sections.find((s) => s.id === "methodology")?.bodyMd).toContain(SYNTHETIC_EVIDENCE_LABEL);
    expect([report?.markdown?.includes(SYNTHETIC_EVIDENCE_LABEL), report?.markdown?.includes(MOCK_MODE_LABEL)]).toEqual([true, true]);
    expect(report?.audit?.numericOnly.length).toBeGreaterThan(0);
  });

  it("9–10. aggregates the panel, and neither the panel nor a chat turn changes the run", async () => {
    const runId = p.runIds[0] ?? "";
    const [before, counts] = [await runDigest(t.ctx, runId), await rowCounts(t.ctx, p)];
    const panelId = await runPanelJob(t, p.jobs, { runId, groupId: p.groupId });
    const panel = await t.ctx.repos.interviews.findById(panelId);
    const psm = panel?.results?.psm;
    expect([panel?.status, await errorEvents(t.ctx, [["interview", panelId]])]).toEqual(["completed", 0]);
    expect(psm !== undefined && psm.pmc !== null && psm.opp !== null && psm.ipp !== null && psm.pme !== null && psm.pmc <= psm.opp && psm.opp <= psm.pme && psm.pmc <= psm.ipp && psm.ipp <= psm.pme).toBe(true);
    const demand = panel?.results?.gaborGranger?.demand ?? [];
    expect(demand.every((d, i) => i === 0 || d <= (demand[i - 1] ?? 1))).toBe(true);
    expect(Object.values(panel?.results?.questions["q-recommend"]?.bySegment ?? {}).reduce((s, q) => s + q.n, 0)).toBe(12);
    const agent = (await t.ctx.repos.agents.listByWorld(p.worldId)).find((a) => a.actorRole === null);
    await (await answerInterview(t.ctx, { runId, runGroupId: p.groupId, agentId: agent?.id ?? "", message: "Would you pay $249?" })).response.text();
    expect([await runDigest(t.ctx, runId), await rowCounts(t.ctx, p)]).toEqual([before, counts]);
  });

  it("6. reproduces digests, the evidence hash and the canonical report on a fresh database", async () => {
    const baseline = await digests(t.ctx, p.runIds);
    expect(new Set(baseline).size).toBe(2); // the two replicas differ from each other
    const fresh = await createTestEngine();
    const again = await runPipeline(fresh);
    expect(await digests(fresh.ctx, again.runIds)).toEqual(baseline);
    const [r1] = await t.ctx.repos.reports.listByScenario(p.scenarioId);
    const [r2] = await fresh.ctx.repos.reports.listByScenario(again.scenarioId);
    expect(r2?.evidenceHash).toBe(r1?.evidenceHash);
    expect(r2 && canonicalReport(r2)).toEqual(r1 && canonicalReport(r1));
    await fresh.close();
  });

  it("7. fails replica 1 after round-02-settle, resumes it and reaches the same digests", async () => {
    const baseline = await digests(t.ctx, p.runIds);
    const broken = await createTestEngine();
    const resumed = await runPipeline(broken, { failOnce: "round-03-events" }); // inline FIFO: replica 1 runs first
    const first = resumed.runIds[0] ?? "";
    expect((await broken.ctx.repos.runs.findById(first))?.status).toBe("failed");
    expect((await resumeRunGroup(broken.ctx, resumed.groupId)).resumedRunIds).toEqual([first]);
    await dispatchQueuedRuns(resumed.jobs, { db: broken.db });
    await resumed.jobs.drain();
    const steps = await stepLog(broken, "run", first, "step.started");
    expect(steps.slice(steps.lastIndexOf("init"))).toEqual(["init", "round-03-events", "round-03-batch-01", "round-03-settle", "round-03-narratives", "finalize"]);
    expect(await digests(broken.ctx, resumed.runIds)).toEqual(baseline);
    await broken.close();
  });

  it("11. runs the canonical pipeline inside the CI budget (NFR-05)", () => {
    expect(pipelineMs).toBeLessThan(60_000);
  });
});
