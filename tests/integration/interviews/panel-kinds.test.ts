// tests/integration/interviews/panel-kinds.test.ts — quota and random selections, every non-price question kind (ENGINE §18.3–§18.6)
import { afterAll, beforeAll, describe, expect, it } from "vitest";

import type { AiClient } from "@/lib/ai/types";
import type { PanelQuestion } from "@/lib/engine/schemas";
import { eventIds, jobEvent } from "@/lib/jobs/events";

import { finishedGroupRecord, PIPELINE_QUESTIONS, replicaSetup } from "../helpers/canonical";
import { createPanel } from "../helpers/engine-factories";
import { createTestJobs } from "../helpers/jobs";
import { runReplica } from "../helpers/run-replica";
import { createTestEngine, type TestEngine } from "../helpers/test-context";

const KINDS: PanelQuestion[] = [
  {
    id: "q-open",
    type: "open",
    text: "What would make you post a complaint about this paddle?",
    choiceMode: "single",
  },
  {
    id: "q-yes",
    type: "yesno",
    text: "Would you buy it in its launch week?",
    choiceMode: "single",
  },
  {
    id: "q-choice",
    type: "choice",
    text: "Which paddle would you pick today?",
    options: ["Kestrel Apex Foam at $249", "Leader Flagship at $300", "Keep my current paddle"],
    choiceMode: "single",
  },
  {
    id: "q-maxdiff",
    type: "choice",
    text: "Which matters most and least to you?",
    options: ["Spin that lasts", "Power", "Control and touch", "Price", "Warranty length"],
    choiceMode: "best_worst",
  },
];

/** Every panel_map call ends in its fallback, as after two invalid replies; other calls pass through. */
function unmapped(ai: AiClient): AiClient {
  return {
    provider: ai.provider,
    structured: async (args) =>
      args.purpose === "panel_map" && args.fallback
        ? { value: args.fallback(), status: "fallback", calls: [] }
        : ai.structured(args),
  };
}

describe("panel question kinds (mock)", () => {
  let t: TestEngine;
  beforeAll(async () => {
    t = await createTestEngine();
  });
  afterAll(async () => t.close());

  it("answers open, yes/no, single-choice and MaxDiff questions for a quota sample", async () => {
    const { group, runIds } = await finishedGroupRecord(t.ctx, { replicas: 1 });
    const runId = runIds[0] ?? "";
    const panel = await createPanel(t.ctx, {
      runId,
      runGroupId: group.id,
      selection: { kind: "quota", perSegment: 1 },
      questions: KINDS,
      title: "Kinds",
    });
    const jobs = createTestJobs(t);
    await jobs.enqueue(
      jobEvent("interview/panel.requested", { interviewId: panel.id }, eventIds.panel(panel.id, 1)),
    );
    await jobs.drain();
    const done = await t.ctx.repos.interviews.findById(panel.id);
    const k = done?.agentIds.length ?? 0;
    const segments = new Set(
      (await t.ctx.repos.agents.findByIds(done?.agentIds ?? [])).map((a) => a.segmentId),
    );
    expect([done?.status, segments.size, done?.answers.length]).toEqual([
      "completed",
      k,
      k * KINDS.length,
    ]);
    const q = (id: string) => done?.results?.questions[id]?.overall;
    expect([
      q("q-open")?.n,
      Object.keys(q("q-yes")?.distribution ?? {}).every((v) => v === "0" || v === "1"),
    ]).toEqual([k, true]);
    expect(
      Math.abs(Object.values(q("q-choice")?.distribution ?? {}).reduce((s, x) => s + x, 0) - 1),
    ).toBeLessThan(1e-9);
    const md = done?.results?.maxdiff;
    expect(md?.items.map((i) => i.label).toSorted()).toEqual(
      [...(KINDS[3]?.options ?? [])].toSorted(),
    );
    expect(md?.items.every((i) => i.score >= 0 && i.score <= 100 && i.appearances > 0)).toBe(true);
  });

  it("keeps every answer as text when the mapping falls back, flags it unmapped and excludes it (FR-INT-05)", async () => {
    const { group, runIds } = await finishedGroupRecord(t.ctx, { replicas: 1 });
    const questions = [...PIPELINE_QUESTIONS, ...KINDS];
    const panel = await createPanel(t.ctx, {
      runId: runIds[0] ?? "",
      runGroupId: group.id,
      selection: { kind: "random", count: 4 },
      questions,
      title: "Unmapped",
    });
    const jobs = createTestJobs({ ctx: { ...t.ctx, ai: unmapped(t.ctx.ai) }, db: t.db });
    await jobs.enqueue(
      jobEvent("interview/panel.requested", { interviewId: panel.id }, eventIds.panel(panel.id, 1)),
    );
    await jobs.drain();
    const done = await t.ctx.repos.interviews.findById(panel.id);
    expect([done?.status, done?.answers.length, done?.answers.every((r) => r.text !== "")]).toEqual(
      ["completed", 4 * questions.length, true],
    );
    expect(
      done?.answers
        .filter((r) => questions.find((q) => q.id === r.questionId)?.type !== "open")
        .every((r) => r.flags.includes("unmapped")),
    ).toBe(true);
    expect([
      done?.results?.psm?.n ?? 0,
      done?.results?.gaborGranger?.n ?? 0,
      done?.results?.questions["q-open"]?.overall.n,
    ]).toEqual([0, 0, 4]);
  });

  it("fails at batch-02 through failPanel with one error event, and the retry (R29) skips the agents batch-01 answered", async () => {
    const { runId, groupId } = await replicaSetup(t.ctx, { size: 30 });
    await runReplica(t.ctx, runId);
    const panel = await createPanel(t.ctx, {
      runId,
      runGroupId: groupId,
      selection: { kind: "all" },
      questions: PIPELINE_QUESTIONS,
    });
    const jobs = createTestJobs(t);
    jobs.failOnce("batch-02");
    await jobs.enqueue(
      jobEvent("interview/panel.requested", { interviewId: panel.id }, eventIds.panel(panel.id, 1)),
    );
    await jobs.drain();
    const failed = await t.ctx.repos.interviews.findById(panel.id);
    const errors = (
      await t.ctx.repos.jobEvents.list({ refType: "interview", refId: panel.id, limit: 200 })
    ).filter((e) => e.code === "error");
    expect([failed?.status, failed?.answers.length, errors.length, failed?.costUsd]).toEqual([
      "failed",
      20 * PIPELINE_QUESTIONS.length,
      1,
      0,
    ]);
    await t.ctx.repos.interviews.transition(panel.id, "queued"); // what retryPanel (R29) does before it sends the event
    await jobs.enqueue(
      jobEvent("interview/panel.requested", { interviewId: panel.id }, eventIds.panel(panel.id, 2)),
    );
    await jobs.drain();
    const done = await t.ctx.repos.interviews.findById(panel.id);
    const batches = (
      await t.ctx.repos.jobEvents.list({ refType: "interview", refId: panel.id, limit: 200 })
    ).filter((e) => e.code === "step.completed" && e.stepId?.startsWith("batch-"));
    expect([
      done?.status,
      done?.answers.length,
      new Set(done?.answers.map((a) => a.agentId)).size,
    ]).toEqual(["completed", panel.agentIds.length * PIPELINE_QUESTIONS.length, panel.agentIds.length]);
    expect(batches.map((e) => e.stepId)).toEqual(["batch-01", "batch-01", "batch-02"]);
    expect(panel.agentIds.length).toBeGreaterThan(20);
  });
});
