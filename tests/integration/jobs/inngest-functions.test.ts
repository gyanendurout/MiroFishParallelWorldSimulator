import { InngestTestEngine } from "@inngest/test";
import { Inngest } from "inngest";
import { describe, expect, it } from "vitest";

import type { Json, JobDefinition, ProgressReporter } from "@/lib/jobs/driver";
import { toInngestFunction } from "@/lib/jobs/drivers/inngest";

import { threeStepJob } from "./helpers";

const SCENARIO = "0192f1b4-0000-7000-8000-0000000000f1";
const client = new Inngest({ id: "pws-test", isDev: true });

function memoryRuntime() {
  const logs: Array<{ code: string; data?: Record<string, Json> }> = [];
  const progress: ProgressReporter = {
    update: async () => undefined,
    log: async (_level, code, _message, data) =>
      void logs.push({ code, ...(data ? { data } : {}) }),
  };
  return { logs, runtime: { createEngine: async () => undefined, createProgress: () => progress } };
}

const optionsOf = (fn: unknown): Record<string, unknown> =>
  (fn as { opts: Record<string, unknown> }).opts;

describe("toInngestFunction (ARCHITECTURE.md section 7.6)", () => {
  it("runs the definition's steps in order under InngestTestEngine", async () => {
    const calls: string[] = [];
    const { runtime } = memoryRuntime();
    const fn = toInngestFunction(client, threeStepJob(calls), runtime);
    const engine = new InngestTestEngine({
      function: fn,
      events: [{ name: "scenario/extract.requested", data: { scenarioId: SCENARIO } }],
    });

    const { result, ctx } = await engine.execute();
    const stepNames = (ctx.step.run as unknown as { mock: { calls: unknown[][] } }).mock.calls.map(
      (call) => call[0],
    );

    expect(result).toEqual({ status: "completed" });
    expect([...new Set(stepNames)]).toEqual(["chunk", "extract-batch-01", "finalize"]);
  });

  it("maps id, trigger, retries and concurrency, and adds cancelOn for runs", () => {
    const { runtime } = memoryRuntime();
    const definition: JobDefinition<"run/replica.requested"> = {
      id: "run-simulation",
      trigger: "run/replica.requested",
      retries: 3,
      concurrency: [{ limit: 3 }, { limit: 1, key: "event.data.runId" }],
      cancelOnRunId: true,
      subject: (data) => ({ kind: "run", id: data.runId }),
      handler: async () => ({ status: "completed" }),
      onFailure: async () => undefined,
    };

    const options = optionsOf(toInngestFunction(client, definition, runtime));

    expect(options).toMatchObject({
      id: "run-simulation",
      triggers: [{ event: "run/replica.requested" }],
      retries: 3,
      concurrency: [{ limit: 3 }, { limit: 1, key: "event.data.runId" }],
      cancelOn: [{ event: "run/cancel.requested", if: "async.data.runId == event.data.runId" }],
    });
  });

  it("rejects an invalid payload instead of running the handler", async () => {
    const calls: string[] = [];
    const { runtime } = memoryRuntime();
    const fn = toInngestFunction(client, threeStepJob(calls), runtime);
    const engine = new InngestTestEngine({
      function: fn,
      events: [{ name: "scenario/extract.requested", data: { scenarioId: "nope" } }],
    });

    const { error } = await engine.execute();

    expect(error).toBeDefined();
    expect(calls).toEqual([]);
  });

  it("marks a retried step with a step.retry warning", async () => {
    const calls: string[] = [];
    const { runtime, logs } = memoryRuntime();
    const fn = toInngestFunction(client, threeStepJob(calls), runtime);
    const engine = new InngestTestEngine({
      function: fn,
      events: [{ name: "scenario/extract.requested", data: { scenarioId: SCENARIO } }],
      transformCtx: (ctx) => ({ ...ctx, attempt: 1 }),
    });

    await engine.execute();

    expect(logs.find((l) => l.code === "step.retry")).toEqual({
      code: "step.retry",
      data: { attempt: 2 },
    });
  });
});
