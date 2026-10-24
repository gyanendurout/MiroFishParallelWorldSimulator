// tests/integration/runs/narratives.test.ts
import { afterAll, beforeAll, describe, expect, it } from "vitest";

import { roundNarrativesStep } from "@/lib/engine/narratives";
import { roundMetrics } from "@/tests/helpers/records";

import { buildWorld, createRunGroup, scenarioWithKnowledge } from "../helpers/engine-factories";
import { createTestEngine, type TestEngine } from "../helpers/test-context";

describe("round-RR-narratives step (mock)", () => {
  let t: TestEngine;
  beforeAll(async () => {
    t = await createTestEngine();
  });
  afterAll(async () => t.close());

  it("writes validated narratives and risks for the window and completes the round", async () => {
    const scenario = await scenarioWithKnowledge(t.ctx);
    const world = await buildWorld(t.ctx, scenario.id, { size: 12, seed: 7 });
    const { runs } = await createRunGroup(t.ctx, { world, config: { replicas: 1, schedule: { kind: "preset", preset: "uniform-12h", rounds: 4 } } });
    const run = runs[0];
    if (!run) throw new Error("expected a run");
    await t.ctx.repos.runs.update(run.id, { status: "running", currentRound: 3 });
    const agents = (await t.ctx.repos.agents.listByWorld(world.id)).filter((a) => a.actorRole === null);
    await t.ctx.repos.posts.upsertMany(Array.from({ length: 24 }, (_, i) => {
      const author = agents[i % agents.length];
      return { worldId: world.id, runId: run.id, round: 1 + (i % 4), seq: (1 + (i % 4)) * 100000 + 1 + i, simMinute: 600 + 60 * i, platform: "feed" as const, kind: "post" as const,
        authorAgentId: author?.id ?? null, authorSegmentId: author?.segmentId ?? null, content: `Post ${i} about ${i % 2 === 0 ? "price" : "durability"}`, sentiment: i % 3 === 0 ? -0.6 : 0.4,
        topics: [i % 2 === 0 ? "price" : "durability"], mentionsSubject: true, brandMentions: ["subject"] };
    }));
    await t.ctx.repos.runRounds.insertPending(run.id, [1, 2, 3, 4].map((round) => ({ round, simStartMinute: 540 + 720 * (round - 1), hours: 12 })));
    for (const round of [1, 2, 3, 4]) {
      await t.ctx.repos.runRounds.update(run.id, round, { status: "running" });
      await t.ctx.repos.runRounds.update(run.id, round, { status: "settled", metrics: roundMetrics({ round, negShare: 0.4 }) });
    }

    const first = await roundNarrativesStep(t.ctx, { runId: run.id, round: 4 });
    expect(first.summary).toMatchObject({ stop: null, skipped: false });
    const rows = await t.ctx.repos.narratives.listByRun(run.id);
    const ids = new Set((await t.ctx.repos.posts.listInRounds({ worldId: world.id, runId: run.id, fromRound: 1, toRound: 4 })).map((p) => p.id));
    expect(rows.length).toBeGreaterThan(0);
    expect(rows.every((r) => r.representativePostIds.length >= 1 && r.representativePostIds.every((id) => ids.has(id)))).toBe(true);
    expect(rows.find((r) => r.kind === "risk")?.risk).toMatchObject({ probabilityValue: 0.4, proximityDays: 3 });
    expect((await t.ctx.repos.runs.findById(run.id))?.currentRound).toBe(4);
    await roundNarrativesStep(t.ctx, { runId: run.id, round: 4 });
    expect((await t.ctx.repos.narratives.listByRun(run.id)).map((r) => [r.kind, r.ordinal, r.title])).toEqual(rows.map((r) => [r.kind, r.ordinal, r.title]));
  });

  it("skips without a call when the run is stopped, and at the cost cap with a warn event but still advances the round", async () => {
    const scenario = await scenarioWithKnowledge(t.ctx);
    const world = await buildWorld(t.ctx, scenario.id, { size: 12, seed: 9 });
    const { runs } = await createRunGroup(t.ctx, { world, config: { replicas: 2 } });
    const [stopped, capped] = runs;
    if (!stopped || !capped) throw new Error("expected two runs");

    await t.ctx.repos.runs.update(stopped.id, { status: "running", cancelRequested: true });
    const cancelled = await roundNarrativesStep(t.ctx, { runId: stopped.id, round: 4 });
    expect(cancelled.summary).toEqual({ stop: "cancelled", narratives: 0, risks: 0, skipped: true });
    expect(cancelled.events).toEqual([]);

    await t.ctx.repos.runs.update(capped.id, { status: "running", currentRound: 3 });
    await t.ctx.repos.runs.addCost(capped.id, { costUsd: 1.99, llmCalls: 0 });
    const gated = await roundNarrativesStep(t.ctx, { runId: capped.id, round: 4 });
    expect(gated.summary).toEqual({ stop: "cost_cap", narratives: 0, risks: 0, skipped: true });
    expect(gated.events.map((e) => [e.level, e.code])).toEqual([["warn", "cost.cap_reached"]]);
    expect((await t.ctx.repos.runs.findById(capped.id))?.currentRound).toBe(4);
    expect(await t.ctx.repos.narratives.listByRun(capped.id)).toEqual([]);
  });

  it("keeps the round's narratives when the analyst reply falls back, and reports removed refs bounded", async () => {
    const scenario = await scenarioWithKnowledge(t.ctx);
    const world = await buildWorld(t.ctx, scenario.id, { size: 12, seed: 11 });
    const { runs } = await createRunGroup(t.ctx, { world, config: { replicas: 1 } });
    const run = runs[0];
    if (!run) throw new Error("expected a run");
    await t.ctx.repos.runs.update(run.id, { status: "running" });
    await roundNarrativesStep(t.ctx, { runId: run.id, round: 1 });
    const before = (await t.ctx.repos.narratives.listByRun(run.id)).map((r) => r.id);
    const answer = (value: { narratives: never[]; risks: never[]; removedRefs: string[] }, status: "ok" | "fallback") =>
      ({ ...t.ctx, ai: { ...t.ctx.ai, structured: async () => ({ value, status, calls: [] }) } }) as unknown as typeof t.ctx;

    const fell = await roundNarrativesStep(answer({ narratives: [], risks: [], removedRefs: [] }, "fallback"), { runId: run.id, round: 1 });
    expect(fell.summary).toEqual({ stop: null, narratives: 0, risks: 0, skipped: true });
    expect(fell.events.map((e) => e.code)).toEqual(["narratives.fallback"]);
    expect((await t.ctx.repos.narratives.listByRun(run.id)).map((r) => r.id)).toEqual(before);

    const refs = Array.from({ length: 30 }, (_, i) => `P${i}${"x".repeat(100)}`);
    const removed = await roundNarrativesStep(answer({ narratives: [], risks: [], removedRefs: refs }, "ok"), { runId: run.id, round: 1 });
    const [event] = removed.events;
    expect([event?.code, event?.data.count, (event?.data.refs as string[]).length, Math.max(...(event?.data.refs as string[]).map((r) => r.length))]).toEqual(["narratives.ids_removed", 30, 10, 40]);
    expect(await t.ctx.repos.narratives.listByRun(run.id)).toEqual([]);
  });
});
