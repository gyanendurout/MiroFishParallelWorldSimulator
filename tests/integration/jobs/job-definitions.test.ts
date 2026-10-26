// tests/integration/jobs/job-definitions.test.ts — API §6.2 options, D55 follow-ups and the per-step context
import { InngestTestEngine } from "@inngest/test";
import { Inngest } from "inngest";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

import type { AiWarningSink } from "@/lib/ai/structured";
import { getEnv } from "@/lib/config/env";
import { stepResult } from "@/lib/engine/context";
import type { StepContext } from "@/lib/jobs/driver";
import { toInngestFunction } from "@/lib/jobs/drivers/inngest";
import { jobDefinitions } from "@/lib/jobs/functions";
import { followUpEvents, runSimulation } from "@/lib/jobs/functions/run-simulation";
import { startRunGroup } from "@/lib/jobs/functions/start-run-group";
import { engineStep } from "@/lib/jobs/functions/steps";
import { runInStep } from "@/lib/jobs/progress";

import { replicaSetup } from "../helpers/canonical";
import { recordingDriver, testJobEngine, testProgress } from "../helpers/jobs";
import { createTestEngine, type TestEngine } from "../helpers/test-context";

const G = "0192f1b4-0000-7000-8000-0000000000a1";
const R = "0192f1b4-0000-7000-8000-0000000000a2";
const P = "0192f1b4-0000-7000-8000-0000000000a3";
const client = new Inngest({ id: "pws-test", isDev: true });
/** The inline shim's essentials: steps run once, in order, inside their step id. */
const step: StepContext = {
  runStep: (name, fn) => runInStep(name, fn),
  runParallel: async (steps) => Promise.all(steps.map((x) => runInStep(x.name, x.fn))),
  sendEvent: async () => undefined,
};

describe("job definitions (API §6.2)", () => {
  let t: TestEngine;
  beforeAll(async () => {
    t = await createTestEngine();
  });
  afterAll(async () => t.close());

  it("declares ids, triggers, retries, concurrency, subjects and the cancel rule", () => {
    expect(jobDefinitions.map((d) => [d.id, d.trigger, d.retries])).toEqual([
      ["extract-knowledge", "scenario/extract.requested", 3],
      ["build-world", "world/build.requested", 3],
      ["start-run-group", "run/start.requested", 3],
      ["run-simulation", "run/replica.requested", 3],
      ["generate-report", "report/generate.requested", 3],
      ["run-panel", "interview/panel.requested", 3],
    ]);
    expect(jobDefinitions.map((d) => d.concurrency)).toEqual([
      [{ limit: 1, key: "event.data.scenarioId" }],
      [{ limit: 1, key: "event.data.worldId" }],
      [{ limit: 1, key: "event.data.runGroupId" }],
      [{ limit: getEnv().MAX_CONCURRENT_RUNS }, { limit: 1, key: "event.data.runId" }],
      [{ limit: 2 }, { limit: 1, key: "event.data.reportId" }],
      [{ limit: 2 }, { limit: 1, key: "event.data.interviewId" }],
    ]);
    expect(jobDefinitions.filter((d) => d.cancelOnRunId).map((d) => d.id)).toEqual([
      "run-simulation",
    ]);
    expect(startRunGroup.subject({ runGroupId: G })).toEqual({ kind: "run_group", id: G });
  });

  it("builds a replica's follow-ups: the auto-report's first event, then a dispatch request (D55)", () => {
    expect(followUpEvents({ runGroupId: G, runId: R, dispatchCount: 2, reportId: P })).toEqual([
      { name: "report/generate.requested", data: { reportId: P }, id: `report:${P}:1` },
      { name: "run/start.requested", data: { runGroupId: G }, id: `run-followup:${R}:2` },
    ]);
    expect(
      followUpEvents({ runGroupId: G, runId: R, dispatchCount: 1, reportId: null }).map(
        (e) => e.id,
      ),
    ).toEqual([`run-followup:${R}:1`]);
  });

  it("runs start-run-group's dispatch step under @inngest/test and announces the queued replicas with their dispatch", async () => {
    const { groupId, runIds } = await replicaSetup(t.ctx, { replicas: 2 });
    const driver = recordingDriver();
    const fn = toInngestFunction(client, startRunGroup, {
      createEngine: async () => testJobEngine(t, () => driver),
      createProgress: testProgress(t),
    });
    const { result } = await new InngestTestEngine({
      function: fn,
      events: [{ name: "run/start.requested", data: { runGroupId: groupId } }],
    }).execute();
    expect(result).toEqual({ status: "completed" });
    expect(driver.sent.map((e) => [e.name, e.id, e.data])).toEqual(
      runIds.map((id) => [
        "run/replica.requested",
        `run-replica:${id}:1`,
        { runGroupId: groupId, runId: id, resume: false, dispatchCount: 1 },
      ]),
    );
    expect(
      (await t.ctx.repos.jobEvents.list({ refType: "run_group", refId: groupId, limit: 10 })).map(
        (e) => [e.code, e.stepId],
      ),
    ).toEqual([
      ["step.started", "dispatch"],
      ["step.completed", "dispatch"],
    ]);
  });

  it("runs each engine step on its own context whose signal aborts when the step fails (Lane A step deadline)", async () => {
    const signals: AbortSignal[] = [];
    const progress = testProgress(t)({ kind: "scenario", id: G });
    const engine = {
      ...testJobEngine(t, () => recordingDriver()),
      forStep: (signal: AbortSignal) => (signals.push(signal), { ...t.ctx, signal }),
    };
    expect(
      await engineStep({ step, progress, engine }, "ok", async (ctx) =>
        stepResult({ aborted: ctx.signal.aborted }),
      ),
    ).toEqual({ aborted: false });
    await expect(
      engineStep({ step, progress, engine }, "boom", async () => Promise.reject(new Error("boom"))),
    ).rejects.toThrow("boom");
    expect(signals.map((x) => x.aborted)).toEqual([false, true]);
  });

  it("writes a step's domain events with its step id and turns a ledger failure into a warn event and a charge", async () => {
    const { runId, groupId } = await replicaSetup(t.ctx);
    const run = await t.ctx.repos.runs.findById(runId);
    const progress = testProgress(t)({ kind: "run", id: runId });
    let sink: AiWarningSink = () => undefined;
    const engine = {
      ...testJobEngine(t, () => recordingDriver()),
      forStep: (signal: AbortSignal, onWarning: AiWarningSink) => (
        (sink = onWarning),
        { ...t.ctx, signal }
      ),
    };
    await engineStep({ step, progress, engine }, "round-01-batch-01", async () => {
      await sink("llm.ledger_write_failed", {
        costUsd: 0.75,
        model: "claude-haiku-5-5",
        attempt: 1,
        errorMessage: "database unavailable",
        ref: {
          scenarioId: run?.scenarioId ?? "",
          refType: "run",
          refId: runId,
          worldId: run?.worldId ?? null,
          runId,
        },
      });
      return stepResult({ ok: true }, [
        { level: "info", code: "round.note", message: "a note", data: { n: 1 } },
      ]);
    });
    const events = (
      await t.ctx.repos.jobEvents.list({ refType: "run", refId: runId, limit: 20 })
    ).filter((e) => e.code !== "run.status");
    expect(events.map((e) => [e.level, e.code, e.stepId, e.data])).toEqual([
      [
        "warn",
        "llm.ledger_write_failed",
        "round-01-batch-01",
        {
          costUsd: 0.75,
          model: "claude-haiku-5-5",
          attempt: 1,
          errorMessage: "database unavailable",
        },
      ],
      ["info", "round.note", "round-01-batch-01", { n: 1 }],
    ]);
    expect([
      (await t.ctx.repos.runs.findById(runId))?.costUsd,
      (await t.ctx.repos.runGroups.findById(groupId))?.costUsd,
    ]).toEqual([0.75, 0.75]);
  });

  it("sends no follow-ups from an old dispatch's onFailure, and fails nothing (review I1)", async () => {
    const { runId, groupId } = await replicaSetup(t.ctx);
    await t.ctx.repos.runs.claimDispatchSlots(1);
    await t.ctx.repos.runs.claimDispatchSlots(1); // still one claim: dispatch 1 is the current one
    const driver = recordingDriver();
    const engine = testJobEngine(t, () => driver);
    const event = { name: "run/replica.requested" as const, id: "x", data: { runGroupId: groupId, runId, resume: false, dispatchCount: 7 } };
    await runSimulation.onFailure({ event, error: { code: "INTERNAL", message: "old job died" }, engine });
    expect([driver.sent, (await t.ctx.repos.runs.findById(runId))?.status]).toEqual([[], "queued"]);
  });
});
