import { InngestTestEngine, mockCtx } from "@inngest/test";
import { Inngest, StepError, serializeError } from "inngest";
import { errors } from "inngest/internals";
import { afterEach, describe, expect, it, vi } from "vitest";

import type { Json, JobDefinition, JobSubject, ProgressReporter } from "@/lib/jobs/driver";
import { failureMarkOf, toInngestFunction } from "@/lib/jobs/drivers/inngest";
import { eventIds, jobEvent } from "@/lib/jobs/events";
import { JOB_FAILED_MESSAGE } from "@/lib/jobs/failure";
import { UpstreamAiError, ValidationError } from "@/lib/utils/errors";

import { captureStderr, threeStepJob } from "./helpers";

const SCENARIO = "0192f1b4-0000-7000-8000-0000000000f1";
const WORLD = "0192f1b4-0000-7000-8000-0000000000f2";
const GROUP = "0192f1b4-0000-7000-8000-0000000000f3";
const client = new Inngest({ id: "pws-test", isDev: true });

function memoryRuntime() {
  const logs: Array<{ code: string; data?: Record<string, Json> }> = [];
  const subjects: JobSubject[] = [];
  const progress: ProgressReporter = {
    update: async () => undefined,
    log: async (_level, code, _message, data) =>
      void logs.push({ code, ...(data ? { data } : {}) }),
  };
  const runtime = {
    createEngine: async () => undefined,
    createProgress: (subject: JobSubject) => {
      subjects.push(subject);
      return progress;
    },
  };
  return { logs, subjects, runtime };
}

const optionsOf = (fn: unknown): Record<string, unknown> =>
  (fn as { opts: Record<string, unknown> }).opts;
const onFailureOf = (fn: unknown) => optionsOf(fn).onFailure as (ctx: unknown) => Promise<void>;

const extractEvent = (data: Record<string, unknown> = { scenarioId: SCENARIO }) => ({
  name: "scenario/extract.requested",
  data,
});
const providerDown = () =>
  new UpstreamAiError("provider down", { provider: "anthropic", reason: "provider_unavailable" });

/** `chunk` succeeds, then `extract-batch-01` throws `error()` on every attempt. */
function failingJob(
  calls: string[],
  error: () => unknown,
): JobDefinition<"scenario/extract.requested"> {
  return threeStepJob(calls, {
    handler: async ({ step }) => {
      await step.runStep("chunk", async () => ({ ok: true }));
      await step.runStep("extract-batch-01", async () => {
        throw error();
      });
      return { status: "completed" };
    },
  });
}

/**
 * Inngest's step state for one failure-handler run, kept across re-invocations: a step that
 * completed returns its stored output without running again; a step that threw has no state, so
 * the next invocation runs it again.
 */
function memoSteps() {
  const done = new Map<string, unknown>();
  const ran: string[] = [];
  const step = {
    run: async (id: string, fn: () => Promise<unknown>): Promise<unknown> => {
      if (done.has(id)) return done.get(id);
      ran.push(id);
      const output = await fn();
      done.set(id, output);
      return output;
    },
  };
  return { step, ran };
}

/** The failure-handler context Inngest builds from `inngest/function.failed`. */
function failedRun(data: unknown, error: Error, step = memoSteps().step) {
  const original = { id: eventIds.extract(SCENARIO, 1), name: "scenario/extract.requested", data };
  return {
    event: {
      name: "inngest/function.failed",
      data: {
        function_id: "extract-knowledge",
        run_id: "run-1",
        error: serializeError(error),
        event: original,
      },
    },
    error,
    step,
  };
}

/** The error Inngest hands the failure handler after `providerDown` exhausted extract-batch-01. */
async function deliveredProviderDown(): Promise<Error> {
  const runError = await runFailure(await lastAttemptError(providerDown));
  return errors.deserializeError(runError as Parameters<typeof errors.deserializeError>[0]);
}

/** Runs `definition` as its last allowed attempt (attempt 4 of 4) and returns the failure and logs. */
async function lastAttempt(definition: JobDefinition<"scenario/extract.requested">) {
  const { runtime, logs } = memoryRuntime();
  const engine = new InngestTestEngine({
    function: toInngestFunction(client, definition, runtime),
    events: [extractEvent()],
    transformCtx: (ctx) => ({ ...mockCtx(ctx), attempt: 3, maxAttempts: 4 }),
  });
  return { error: (await engine.execute()).error, logs };
}

/** What the last attempt of a failing step throws, serialised as Inngest stores the step's error. */
async function lastAttemptError(error: () => unknown): Promise<unknown> {
  return (await lastAttempt(failingJob([], error))).error;
}

/**
 * The run's next execution: Inngest rejects `step.run` for the exhausted step with a StepError built
 * from the stored error, as the SDK does on re-entry, and the run fails as a whole.
 */
async function runFailure(storedError: unknown): Promise<unknown> {
  const fn = toInngestFunction(client, failingJob([], providerDown), memoryRuntime().runtime);
  const exhausted = new StepError("extract-batch-01", storedError);
  const engine = new InngestTestEngine({
    function: fn,
    events: [extractEvent()],
    transformCtx: (ctx) => {
      const mocked = mockCtx(ctx);
      const run = (id: string, handler: () => unknown) =>
        id === "extract-batch-01" ? Promise.reject(exhausted) : mocked.step.run(id, handler);
      return { ...mocked, step: { ...mocked.step, run } } as unknown as typeof mocked;
    },
  });
  return (await engine.execute()).error;
}

afterEach(() => {
  vi.restoreAllMocks();
});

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

  it("omits concurrency and cancelOn when a definition declares neither", () => {
    const definition = threeStepJob([], { concurrency: [] });

    const options = optionsOf(toInngestFunction(client, definition, memoryRuntime().runtime));

    expect(options.concurrency).toBeUndefined();
    expect(options).not.toHaveProperty("cancelOn");
  });

  it("rejects an invalid payload as non-retriable instead of running the handler", async () => {
    const calls: string[] = [];
    const { runtime } = memoryRuntime();
    const fn = toInngestFunction(client, threeStepJob(calls), runtime);
    const engine = new InngestTestEngine({
      function: fn,
      events: [{ name: "scenario/extract.requested", data: { scenarioId: "nope" } }],
    });

    const { error } = await engine.execute();

    expect(error).toMatchObject({ name: "NonRetriableError", message: "Invalid job input." });
    expect(calls).toEqual([]);
  });

  it("runs parallel steps and sends events through Inngest's step tools", async () => {
    const sent: unknown[][] = [];
    const definition = threeStepJob([], {
      handler: async ({ step }) => {
        const outputs = await step.runParallel([
          { name: "extract-batch-01", fn: async () => 1 },
          { name: "extract-batch-02", fn: async () => 2 },
        ]);
        const start = jobEvent(
          "run/start.requested",
          { runGroupId: GROUP },
          eventIds.runStart(GROUP),
        );
        await step.sendEvent("emit-next", start);
        return { status: "completed", reason: outputs.join(",") };
      },
    });
    const engine = new InngestTestEngine({
      function: toInngestFunction(client, definition, memoryRuntime().runtime),
      events: [extractEvent()],
      transformCtx: (ctx) => {
        const mocked = mockCtx(ctx);
        const sendEvent = async (...args: unknown[]) => void sent.push(args);
        return { ...mocked, step: { ...mocked.step, sendEvent } } as unknown as typeof mocked;
      },
    });

    const { result } = await engine.execute();

    expect(result).toEqual({ status: "completed", reason: "1,2" });
    expect(sent).toEqual([
      [
        "emit-next",
        [{ id: `run-start:${GROUP}`, name: "run/start.requested", data: { runGroupId: GROUP } }],
      ],
    ]);
  });
});

describe("step failures under Inngest (API.md section 5.2)", () => {
  it("warns step.retry with the next attempt and the error when Inngest will retry the step", async () => {
    const { runtime, logs } = memoryRuntime();
    const fn = toInngestFunction(client, failingJob([], providerDown), runtime);
    const engine = new InngestTestEngine({ function: fn, events: [extractEvent()] });

    const { error } = await engine.execute();

    expect(logs.filter((l) => l.code === "step.retry")).toEqual([
      { code: "step.retry", data: { attempt: 2, error: "provider down" } },
    ]);
    // A retried failure goes back to Inngest unchanged (no mark), so its retry policy still applies.
    expect(error).toMatchObject({ name: "UpstreamAiError", message: "provider down" });
    expect((error as { cause?: unknown }).cause).toBeUndefined();
  });

  it("writes no step.retry on the last attempt and marks the final failure with it", async () => {
    const { error, logs } = await lastAttempt(failingJob([], providerDown));

    expect(logs.filter((l) => l.code === "step.retry")).toEqual([]);
    expect(error).toMatchObject({
      name: "NonRetriableError",
      message: "provider down",
      cause: {
        step: "extract-batch-01",
        attempt: 4,
        code: "UPSTREAM_AI",
        cause: { name: "UpstreamAiError", message: "provider down", code: "UPSTREAM_AI" },
      },
    });
  });

  it("warns step.retry with a generic message when a step fails with a plain error (M9)", async () => {
    const { runtime, logs } = memoryRuntime();
    const internal = () => new TypeError("Cannot read properties of undefined (reading 'apiKey')");
    const engine = new InngestTestEngine({
      function: toInngestFunction(client, failingJob([], internal), runtime),
      events: [extractEvent()],
    });

    await engine.execute();

    expect(logs.filter((l) => l.code === "step.retry")).toEqual([
      { code: "step.retry", data: { attempt: 2, error: JOB_FAILED_MESSAGE } },
    ]);
  });

  it("logs the original error of a step Inngest will retry once, at warn (T1.9)", async () => {
    const stderr = captureStderr();
    const internal = new TypeError("Cannot read properties of undefined (reading 'apiKey')");
    const engine = new InngestTestEngine({
      function: toInngestFunction(
        client,
        failingJob([], () => internal),
        memoryRuntime().runtime,
      ),
      events: [extractEvent()],
    });

    await engine.execute();

    expect(stderr().filter((line) => line.msg === "job step retry")).toEqual([
      expect.objectContaining({
        level: "warn",
        step: "extract-batch-01",
        attempt: 1,
        err: expect.objectContaining({ name: "TypeError", message: internal.message }),
      }),
    ]);
  });

  it("marks a final failure outside any step with no step and this attempt", async () => {
    const planning = threeStepJob([], {
      handler: async () => {
        throw new Error("planning failed");
      },
    });
    const engine = new InngestTestEngine({
      function: toInngestFunction(client, planning, memoryRuntime().runtime),
      events: [extractEvent()],
    });

    const retried = (await engine.execute()).error;
    const final = (await lastAttempt(planning)).error;

    expect(retried).toMatchObject({ name: "Error", message: "planning failed" });
    expect((retried as { cause?: unknown }).cause).toBeUndefined();
    expect(final).toMatchObject({
      name: "NonRetriableError",
      message: JOB_FAILED_MESSAGE,
      cause: {
        step: null,
        attempt: 4,
        code: "Error",
        cause: { name: "Error", message: "planning failed" },
      },
    });
  });

  it("does not retry a step that failed with a non-retryable error", async () => {
    const { runtime, logs } = memoryRuntime();
    const invalid = () => new ValidationError("bad chunk", { reason: "bad_input" });
    const fn = toInngestFunction(client, failingJob([], invalid), runtime);
    const engine = new InngestTestEngine({ function: fn, events: [extractEvent()] });

    const { error } = await engine.execute();

    expect(logs.filter((l) => l.code === "step.retry")).toEqual([]);
    expect(error).toMatchObject({
      name: "NonRetriableError",
      message: "bad chunk",
      cause: { step: "extract-batch-01", attempt: 1, code: "VALIDATION" },
    });
  });

  it("reads the mark back from the error Inngest rebuilds for the failure handler", async () => {
    const stored = await lastAttemptError(providerDown);
    const rebuilt = errors.deserializeError(
      stored as Parameters<typeof errors.deserializeError>[0],
    );

    expect(failureMarkOf(rebuilt)).toEqual({
      step: "extract-batch-01",
      attempt: 4,
      code: "UPSTREAM_AI",
    });
  });

  it("keeps the failed step's id, attempt and original error when that step fails the run", async () => {
    const runError = await runFailure(await lastAttemptError(providerDown));

    expect(runError).toMatchObject({
      name: "NonRetriableError",
      message: "provider down",
      cause: {
        step: "extract-batch-01",
        attempt: 4,
        code: "UPSTREAM_AI",
        cause: { name: "UpstreamAiError", message: "provider down" },
      },
    });
  });

  it("still names the failed step when the stored step error carries no mark", async () => {
    const runError = await runFailure({ name: "UpstreamAiError", message: "provider down" });

    expect(runError).toMatchObject({
      name: "NonRetriableError",
      message: JOB_FAILED_MESSAGE,
      cause: { step: "extract-batch-01", attempt: null, code: "UpstreamAiError" },
    });
  });
});

describe("the Inngest failure path (ARCHITECTURE.md section 7.5)", () => {
  it("writes exactly one error event, then calls the definition's onFailure", async () => {
    const calls: string[] = [];
    const failures: unknown[] = [];
    const { runtime, logs, subjects } = memoryRuntime();
    captureStderr();
    const definition = threeStepJob(calls, {
      onFailure: async ({ error }) => void failures.push(error),
    });
    const fn = toInngestFunction(client, definition, runtime);

    await onFailureOf(fn)(failedRun({ scenarioId: SCENARIO }, await deliveredProviderDown()));

    expect(logs).toEqual([
      { code: "error", data: { step: "extract-batch-01", attempt: 4, message: "provider down" } },
    ]);
    expect(subjects).toEqual([{ kind: "scenario", id: SCENARIO }]);
    expect(failures).toEqual([{ code: "UPSTREAM_AI", message: "provider down" }]);
  });

  it("is idempotent: run again after onFailure threw, it writes no second error event (I5)", async () => {
    const { runtime, logs } = memoryRuntime();
    captureStderr();
    let attempts = 0;
    const definition = threeStepJob([], {
      onFailure: async () => {
        attempts += 1;
        if (attempts === 1) throw new Error("database busy");
      },
    });
    const fn = toInngestFunction(client, definition, runtime);
    const { step, ran } = memoSteps();
    const context = failedRun({ scenarioId: SCENARIO }, await deliveredProviderDown(), step);

    await expect(onFailureOf(fn)(context)).rejects.toThrow("database busy");
    await onFailureOf(fn)(context);

    expect(logs.filter((l) => l.code === "error")).toHaveLength(1);
    expect(ran).toEqual(["error-event", "on-failure", "on-failure"]);
    expect(attempts).toBe(2);
  });

  it("logs the failed job once, with the original error in its cause chain (I6)", async () => {
    const stderr = captureStderr();
    const fn = toInngestFunction(client, threeStepJob([]), memoryRuntime().runtime);
    const { step } = memoSteps();
    const delivered = await deliveredProviderDown();

    await onFailureOf(fn)(failedRun({ scenarioId: SCENARIO }, delivered, step));
    await onFailureOf(fn)(failedRun({ scenarioId: SCENARIO }, delivered, step));

    expect(stderr().filter((line) => line.msg === "job failed")).toEqual([
      expect.objectContaining({
        job: "extract-knowledge",
        eventId: eventIds.extract(SCENARIO, 1),
        runId: "run-1",
        step: "extract-batch-01",
        attempt: 4,
        err: expect.objectContaining({
          name: "NonRetriableError",
          cause: expect.objectContaining({
            cause: expect.objectContaining({ name: "UpstreamAiError", message: "provider down" }),
          }),
        }),
      }),
    ]);
  });

  it("records a failure Inngest raised itself with no step or attempt and a generic message", async () => {
    const failures: unknown[] = [];
    const { runtime, logs } = memoryRuntime();
    const stderr = captureStderr();
    const definition = threeStepJob([], {
      onFailure: async ({ error }) => void failures.push(error),
    });
    const fn = toInngestFunction(client, definition, runtime);

    await onFailureOf(fn)(failedRun({ scenarioId: SCENARIO }, new Error("function timed out")));

    expect(logs).toEqual([
      { code: "error", data: { step: null, attempt: null, message: JOB_FAILED_MESSAGE } },
    ]);
    expect(failures).toEqual([{ code: "Error", message: JOB_FAILED_MESSAGE }]);
    expect(stderr()).toContainEqual(
      expect.objectContaining({
        msg: "job failed",
        err: expect.objectContaining({ message: "function timed out" }),
      }),
    );
  });

  it("logs a failed job with an invalid payload instead of throwing", async () => {
    const calls: string[] = [];
    const { runtime, logs } = memoryRuntime();
    const stderr = captureStderr();
    const fn = toInngestFunction(client, threeStepJob(calls), runtime);
    const invalid = failedRun({ scenarioId: "nope" }, new Error("Invalid job input."));

    await expect(onFailureOf(fn)(invalid)).resolves.toBeUndefined();

    expect(logs).toEqual([]);
    expect(calls).toEqual([]);
    expect(stderr()).toContainEqual(
      expect.objectContaining({
        level: "error",
        msg: "job failed",
        job: "extract-knowledge",
        eventId: eventIds.extract(SCENARIO, 1),
        runId: "run-1",
        invalidPayload: true,
        subject: null,
      }),
    );
  });

  it("logs an invalid payload's Zod issues as paths only (I6)", async () => {
    const stderr = captureStderr();
    const fn = toInngestFunction(client, threeStepJob([]), memoryRuntime().runtime);
    const engine = new InngestTestEngine({
      function: fn,
      events: [extractEvent({ scenarioId: "the-secret-id" })],
    });
    const stored = (await engine.execute()).error;
    const delivered = errors.deserializeError(
      stored as Parameters<typeof errors.deserializeError>[0],
    );

    await onFailureOf(fn)(failedRun({ scenarioId: "the-secret-id" }, delivered));

    const [line] = stderr().filter((entry) => entry.msg === "job failed");
    expect(line).toMatchObject({ invalidPayload: true });
    expect(JSON.stringify(line)).toContain("scenarioId");
    expect(JSON.stringify(line)).not.toMatch(/the-secret-id|Invalid UUID/);
  });

  it("still writes the error event when an invalid payload names a real subject", async () => {
    const failures: unknown[] = [];
    const { runtime, logs, subjects } = memoryRuntime();
    captureStderr();
    const definition: JobDefinition<"world/build.requested"> = {
      id: "build-world",
      trigger: "world/build.requested",
      retries: 3,
      concurrency: [{ limit: 1, key: "event.data.worldId" }],
      subject: (data) => ({ kind: "world", id: data.worldId }),
      handler: async () => ({ status: "completed" }),
      onFailure: async ({ error }) => void failures.push(error),
    };
    const fn = toInngestFunction(client, definition, runtime);

    await onFailureOf(fn)(failedRun({ scenarioId: SCENARIO, worldId: WORLD }, new Error("bad")));

    expect(subjects).toEqual([{ kind: "world", id: WORLD }]);
    expect(logs).toEqual([
      { code: "error", data: { step: null, attempt: null, message: JOB_FAILED_MESSAGE } },
    ]);
    expect(failures).toEqual([]);
  });
});
