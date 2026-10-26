import { afterAll, beforeAll, describe, expect, it } from "vitest";

import {
  failPanel,
  panelAggregateStep,
  panelBatchStep,
  panelBatches,
  resolvePanelAgents,
} from "@/lib/engine/interview/panel-steps";
import type { PanelQuestion } from "@/lib/engine/schemas";
import { ValidationError } from "@/lib/utils/errors";

import { finishedGroupRecord } from "../helpers/canonical";
import { createPanel } from "../helpers/engine-factories";
import { runDigest } from "../helpers/run-replica";
import { createTestEngine, type TestEngine } from "../helpers/test-context";

const QUESTIONS: PanelQuestion[] = [
  {
    id: "q-psm",
    type: "price_psm",
    text: "At what prices would the paddle feel too cheap, a bargain, getting expensive or too expensive?",
    productLabel: "Kestrel Apex Foam",
    choiceMode: "single",
  },
  {
    id: "q-gg",
    type: "price_gg",
    text: "How likely are you to buy it in the next 3 months at $X?",
    prices: [199, 249, 299, 333],
    productLabel: "Kestrel Apex Foam",
    choiceMode: "single",
  },
  {
    id: "q-likely",
    type: "scale",
    text: "How likely are you to recommend it?",
    scale: {
      min: 1,
      max: 5,
      anchors: ["not at all", "unlikely", "maybe", "likely", "very likely"],
    },
    choiceMode: "single",
  },
];

describe("run-panel steps (mock; ENGINE §21.2 invariant 9)", () => {
  let t: TestEngine;
  beforeAll(async () => {
    t = await createTestEngine();
  });
  afterAll(async () => t.close());

  it("resolves the selection deterministically and rejects agents outside the world", async () => {
    const { runIds } = await finishedGroupRecord(t.ctx, { replicas: 1 });
    const runId = runIds[0] ?? "";
    expect(await resolvePanelAgents(t.ctx, { runId, selection: { kind: "all" } })).toHaveLength(12);
    const random = await resolvePanelAgents(t.ctx, {
      runId,
      selection: { kind: "random", count: 5 },
    });
    expect([random.length, random]).toEqual([
      5,
      await resolvePanelAgents(t.ctx, { runId, selection: { kind: "random", count: 5 } }),
    ]);
    await expect(
      resolvePanelAgents(t.ctx, {
        runId,
        selection: { kind: "agents", agentIds: ["00000000-0000-7000-8000-000000000000"] },
      }),
    ).rejects.toBeInstanceOf(ValidationError);
  });

  it("persists each panel's seed ordinal at creation and draws its selection from it (T2.10 follow-up)", async () => {
    const { group, runIds } = await finishedGroupRecord(t.ctx, { replicas: 1 });
    const runId = runIds[0] ?? "";
    const selection = { kind: "random" as const, count: 5 };
    const first = await createPanel(t.ctx, {
      runId,
      runGroupId: group.id,
      selection,
      questions: QUESTIONS,
    });
    const second = await createPanel(t.ctx, {
      runId,
      runGroupId: group.id,
      selection,
      questions: QUESTIONS,
    });
    expect([
      first.seedOrdinal,
      second.seedOrdinal,
      await t.ctx.repos.interviews.nextPanelOrdinal(runId),
    ]).toEqual([0, 1, 2]);
    expect(await resolvePanelAgents(t.ctx, { runId, selection, ordinal: 0 })).toEqual(
      first.agentIds,
    );
    expect(await resolvePanelAgents(t.ctx, { runId, selection, ordinal: 1 })).toEqual(
      second.agentIds,
    );
    expect(first.agentIds).not.toEqual(second.agentIds);
  });

  it("stores the cost spent so far when a panel fails (failPanel)", async () => {
    const { group, runIds } = await finishedGroupRecord(t.ctx, { replicas: 1 });
    const panel = await createPanel(t.ctx, {
      runId: runIds[0] ?? "",
      runGroupId: group.id,
      selection: { kind: "all" },
      questions: QUESTIONS,
    });
    await panelBatchStep(t.ctx, { interviewId: panel.id, batch: 1 });
    await failPanel(t.ctx, {
      interviewId: panel.id,
      error: { code: "UPSTREAM_AI", message: "provider down" },
    });
    const failed = await t.ctx.repos.interviews.findById(panel.id);
    const spent = await t.ctx.repos.llmCalls.sumByRef({ refType: "interview", refId: panel.id });
    expect([
      failed?.status,
      failed?.error?.code,
      failed?.costUsd,
      spent.calls > 0,
      failed?.answers.length,
    ]).toEqual(["failed", "UPSTREAM_AI", spent.costUsd, true, 36]);
  });

  it("answers in free text, maps the values and aggregates PSM, Gabor-Granger and per-segment stats", async () => {
    const { group, runIds } = await finishedGroupRecord(t.ctx, { replicas: 1 });
    const interview = await createPanel(t.ctx, {
      runId: runIds[0] ?? "",
      runGroupId: group.id,
      selection: { kind: "all" },
      questions: QUESTIONS,
    });
    const digestBefore = await runDigest(t.ctx, runIds[0] ?? "");
    const runBefore = await t.ctx.repos.runs.findById(runIds[0] ?? "");
    const batches = await panelBatches(t.ctx, interview.id);
    for (let b = 1; b <= batches; b++)
      await panelBatchStep(t.ctx, { interviewId: interview.id, batch: b });
    expect((await panelBatchStep(t.ctx, { interviewId: interview.id, batch: 1 })).summary).toEqual({
      answered: 0,
      skipped: 12,
    });
    await panelAggregateStep(t.ctx, { interviewId: interview.id });
    // a retried aggregate after its commit landed is a no-op, never an invalid completed -> completed (review I2)
    expect((await panelAggregateStep(t.ctx, { interviewId: interview.id })).summary).toEqual({ questions: 3, respondents: 12 });
    // interviews never write run tables and never count toward the run's cost (plan D54, ENGINE §21.2 invariant 10)
    expect(await runDigest(t.ctx, runIds[0] ?? "")).toEqual(digestBefore);
    const runAfter = await t.ctx.repos.runs.findById(runIds[0] ?? "");
    expect([runAfter?.costUsd, runAfter?.llmCallCount]).toEqual([
      runBefore?.costUsd,
      runBefore?.llmCallCount,
    ]);
    const done = await t.ctx.repos.interviews.findById(interview.id);
    expect([
      done?.status,
      done?.answers.length,
      done?.progress?.done,
      done?.progress?.total,
    ]).toEqual(["completed", 36, 12, 12]);
    const psm = done?.results?.psm;
    expect(
      psm &&
        psm.pmc !== null &&
        psm.opp !== null &&
        psm.ipp !== null &&
        psm.pme !== null &&
        psm.pmc <= psm.opp &&
        psm.opp <= psm.pme &&
        psm.pmc <= psm.ipp &&
        psm.ipp <= psm.pme,
    ).toBe(true);
    const demand = done?.results?.gaborGranger?.demand ?? [];
    expect(demand.every((d, i) => i === 0 || d <= (demand[i - 1] ?? 1))).toBe(true);
    const bySegment = done?.results?.questions["q-likely"]?.bySegment ?? {};
    expect(Object.values(bySegment).reduce((s, q) => s + q.n, 0)).toBe(12);
    expect(done?.costUsd).toBe(
      (await t.ctx.repos.llmCalls.sumByRef({ refType: "interview", refId: interview.id })).costUsd,
    );
    expect(
      (
        await t.ctx.repos.jobEvents.list({ refType: "interview", refId: interview.id, limit: 20 })
      ).map((e) => e.data),
    ).toEqual([
      { from: null, to: "queued" },
      { from: "queued", to: "running" },
      { from: "running", to: "completed" },
    ]);
  });
});
