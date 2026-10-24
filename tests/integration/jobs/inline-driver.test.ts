import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { z } from "zod";

import { createRepositories, type Repositories } from "@/lib/db/repositories";
import { createTestDb, type TestDatabase } from "@/lib/db/test-db";
import type { JobDefinition } from "@/lib/jobs/driver";
import { InlineDriver, type Scheduler } from "@/lib/jobs/drivers/inline";
import { eventIds, jobEvent } from "@/lib/jobs/events";
import { JOB_FAILED_MESSAGE } from "@/lib/jobs/failure";

import { makeScenario } from "../helpers/factories";
import { captureStderr, dbRuntime, threeStepJob } from "./helpers";

const immediate = (task: () => Promise<void>): void => void task();

describe("InlineDriver (API.md section 6.5)", () => {
  let t: TestDatabase;
  let repos: Repositories;

  beforeAll(async () => {
    t = await createTestDb();
    repos = createRepositories(t.db);
  });
  afterEach(async () => {
    vi.restoreAllMocks();
    await t.reset();
  });
  afterAll(() => t.close());

  async function ingestingScenario() {
    const scenario = await makeScenario(t.db);
    await repos.scenarios.transition(scenario.id, "ingesting");
    return scenario;
  }

  const extractRequested = (scenarioId: string, attempt = 1) =>
    jobEvent("scenario/extract.requested", { scenarioId }, eventIds.extract(scenarioId, attempt));

  async function errorEvents(scenarioId: string) {
    const events = await repos.jobEvents.list({
      refType: "scenario",
      refId: scenarioId,
      limit: 50,
    });
    return events.filter((e) => e.code === "error");
  }

  it("runs a three-step job in order and records progress and step events", async () => {
    const calls: string[] = [];
    const scenario = await ingestingScenario();
    const driver = new InlineDriver(dbRuntime(t.db, [threeStepJob(calls)]), immediate);

    await driver.enqueue(
      jobEvent(
        "scenario/extract.requested",
        { scenarioId: scenario.id },
        eventIds.extract(scenario.id, 1),
      ),
    );
    await driver.drain();
    const events = await repos.jobEvents.list({
      refType: "scenario",
      refId: scenario.id,
      limit: 20,
    });

    expect(calls).toEqual(["chunk", "extract-batch-01", "finalize"]);
    expect((await repos.scenarios.findById(scenario.id))?.progress).toMatchObject({
      phase: "finalize",
      done: 3,
      total: 3,
    });
    expect(events.filter((e) => e.code === "step.completed").map((e) => e.stepId)).toEqual([
      "chunk",
      "extract-batch-01",
      "finalize",
    ]);
  });

  it("deduplicates events by id", async () => {
    const calls: string[] = [];
    const scenario = await ingestingScenario();
    const driver = new InlineDriver(dbRuntime(t.db, [threeStepJob(calls)]), immediate);
    const event = jobEvent(
      "scenario/extract.requested",
      { scenarioId: scenario.id },
      eventIds.extract(scenario.id, 1),
    );

    await driver.enqueue([event, event]);
    await driver.enqueue(event);
    await driver.drain();

    expect(calls.filter((c) => c === "chunk")).toHaveLength(1);
  });

  it("sends a failed step straight to onFailure with an error event, without retrying", async () => {
    const calls: string[] = [];
    const scenario = await ingestingScenario();
    captureStderr();
    const driver = new InlineDriver(dbRuntime(t.db, [threeStepJob(calls)]), immediate);
    driver.failOnce("extract-batch-01");

    await driver.enqueue(
      jobEvent(
        "scenario/extract.requested",
        { scenarioId: scenario.id },
        eventIds.extract(scenario.id, 1),
      ),
    );
    await driver.drain();
    const codes = (
      await repos.jobEvents.list({ refType: "scenario", refId: scenario.id, limit: 20 })
    ).map((e) => e.code);

    expect(calls).toEqual(["chunk", "onFailure:Injected failure at step extract-batch-01"]);
    expect(codes).toContain("error");
  });

  it("recovers on the next attempt once the fault is used up", async () => {
    const calls: string[] = [];
    const scenario = await ingestingScenario();
    captureStderr();
    const driver = new InlineDriver(dbRuntime(t.db, [threeStepJob(calls)]), immediate);
    driver.failOnce("chunk");

    await driver.enqueue(
      jobEvent(
        "scenario/extract.requested",
        { scenarioId: scenario.id },
        eventIds.extract(scenario.id, 1),
      ),
    );
    await driver.enqueue(
      jobEvent(
        "scenario/extract.requested",
        { scenarioId: scenario.id },
        eventIds.extract(scenario.id, 2),
      ),
    );
    await driver.drain();

    expect(calls).toEqual([
      "onFailure:Injected failure at step chunk",
      "chunk",
      "extract-batch-01",
      "finalize",
    ]);
  });

  it("runs events sent from a step after the current job", async () => {
    const calls: string[] = [];
    const scenario = await ingestingScenario();
    const follower = threeStepJob(calls, {
      handler: async ({ step }) => {
        await step.runStep("emit", async () => {
          calls.push("emit");
          return { ok: true };
        });
        await step.sendEvent(
          "emit-next",
          jobEvent(
            "run/start.requested",
            { runGroupId: scenario.id },
            eventIds.runStart(scenario.id),
          ),
        );
        return { status: "completed" };
      },
    });
    const next: JobDefinition<"run/start.requested"> = {
      id: "start-run-group",
      trigger: "run/start.requested",
      retries: 3,
      concurrency: [{ limit: 1, key: "event.data.runGroupId" }],
      subject: () => ({ kind: "scenario", id: scenario.id }),
      handler: async () => {
        calls.push("next");
        return { status: "completed" };
      },
      onFailure: async () => undefined,
    };
    const driver = new InlineDriver(dbRuntime(t.db, [follower, next]), immediate);

    await driver.enqueue(
      jobEvent(
        "scenario/extract.requested",
        { scenarioId: scenario.id },
        eventIds.extract(scenario.id, 1),
      ),
    );
    await driver.drain();

    expect(calls).toEqual(["emit", "next"]);
  });

  it("runs parallel steps one after another, in array order", async () => {
    const calls: string[] = [];
    const scenario = await ingestingScenario();
    const parallel = threeStepJob(calls, {
      handler: async ({ step }) => {
        const outputs = await step.runParallel(
          ["extract-batch-01", "extract-batch-02"].map((name) => ({
            name,
            fn: async () => {
              calls.push(name);
              return name;
            },
          })),
        );
        return { status: "completed", reason: outputs.join(",") };
      },
    });
    const driver = new InlineDriver(dbRuntime(t.db, [parallel]), immediate);

    await driver.enqueue(extractRequested(scenario.id));
    await driver.drain();

    expect(calls).toEqual(["extract-batch-01", "extract-batch-02"]);
  });

  it("writes exactly one error event with the failed step, attempt and message", async () => {
    const calls: string[] = [];
    const scenario = await ingestingScenario();
    captureStderr();
    const driver = new InlineDriver(dbRuntime(t.db, [threeStepJob(calls)]), immediate);
    driver.failOnce("extract-batch-01");

    await driver.enqueue(extractRequested(scenario.id));
    await driver.drain();

    expect((await errorEvents(scenario.id)).map((e) => [e.level, e.stepId, e.data])).toEqual([
      [
        "error",
        null,
        {
          step: "extract-batch-01",
          attempt: 1,
          message: "Injected failure at step extract-batch-01",
        },
      ],
    ]);
  });

  it("names no step when a job fails outside its steps", async () => {
    const calls: string[] = [];
    const scenario = await ingestingScenario();
    captureStderr();
    const broken = threeStepJob(calls, {
      handler: async () => {
        throw new Error("planning failed");
      },
    });
    const driver = new InlineDriver(dbRuntime(t.db, [broken]), immediate);

    await driver.enqueue(extractRequested(scenario.id));
    await driver.drain();

    expect((await errorEvents(scenario.id)).map((e) => e.data)).toEqual([
      { step: null, attempt: 1, message: JOB_FAILED_MESSAGE },
    ]);
    expect(calls).toEqual([`onFailure:${JOB_FAILED_MESSAGE}`]);
  });

  it("logs the failed job once with its original error, showing users a generic message (I6, M9)", async () => {
    const scenario = await ingestingScenario();
    const stderr = captureStderr();
    const broken = threeStepJob([], {
      handler: async () => {
        throw new TypeError("Cannot read properties of undefined (reading 'apiKey')");
      },
    });
    const driver = new InlineDriver(dbRuntime(t.db, [broken]), immediate);

    await driver.enqueue(extractRequested(scenario.id));
    await driver.drain();

    expect(stderr().filter((line) => line.msg === "job failed")).toEqual([
      expect.objectContaining({
        level: "error",
        job: "extract-knowledge",
        eventId: eventIds.extract(scenario.id, 1),
        step: null,
        attempt: 1,
        err: expect.objectContaining({
          name: "TypeError",
          message: "Cannot read properties of undefined (reading 'apiKey')",
        }),
      }),
    ]);
    expect((await errorEvents(scenario.id)).map((e) => e.data)).toEqual([
      { step: null, attempt: 1, message: JOB_FAILED_MESSAGE },
    ]);
  });

  it("logs a Zod error that fails a step as its issue paths only (I6)", async () => {
    const scenario = await ingestingScenario();
    const stderr = captureStderr();
    const strict = threeStepJob([], {
      handler: async ({ step }) => {
        await step.runStep("chunk", async () => {
          z.object({ price: z.number() }).parse({ price: "the secret price" });
          return { ok: true };
        });
        return { status: "completed" };
      },
    });
    const driver = new InlineDriver(dbRuntime(t.db, [strict]), immediate);

    await driver.enqueue(extractRequested(scenario.id));
    await driver.drain();

    const [line] = stderr().filter((entry) => entry.msg === "job failed");
    expect(line).toMatchObject({ step: "chunk", err: { name: "ZodError", issues: ["price"] } });
    expect(JSON.stringify(line)).not.toMatch(/secret price|expected number/);
  });

  const notEnqueued = {
    code: "INTERNAL",
    status: 503,
    retryable: true,
    details: { reason: "job_enqueue_failed" },
  };

  it("rejects an enqueue the scheduler refuses with 503, running nothing for it (M3, T1.9)", async () => {
    const calls: string[] = [];
    const scenario = await ingestingScenario();
    const refusal = new Error("after() was called outside a request scope");
    let scheduled = 0;
    const outsideRequest: Scheduler = (task) => {
      scheduled += 1;
      if (scheduled === 1) throw refusal;
      void task();
    };
    const driver = new InlineDriver(dbRuntime(t.db, [threeStepJob(calls)]), outsideRequest);

    const error = await driver.enqueue(extractRequested(scenario.id)).catch((e: unknown) => e);
    await driver.drain();

    expect(error).toMatchObject(notEnqueued);
    expect((error as Error).cause).toBe(refusal);
    expect(calls).toEqual([]);

    // The refused event was taken back, so the same id is accepted (not deduplicated) on retry.
    await driver.enqueue(extractRequested(scenario.id));
    await driver.drain();

    expect(calls).toEqual(["chunk", "extract-batch-01", "finalize"]);
  });

  it("fails each refused enqueue once and never spins when the scheduler always throws (T1.9)", async () => {
    const calls: string[] = [];
    const scenario = await ingestingScenario();
    const stderr = captureStderr();
    let attempts = 0;
    const refusing: Scheduler = () => {
      attempts += 1;
      throw new Error("after() was called outside a request scope");
    };
    const driver = new InlineDriver(dbRuntime(t.db, [threeStepJob(calls)]), refusing);

    for (const attempt of [1, 2, 3]) {
      await expect(driver.enqueue(extractRequested(scenario.id, attempt))).rejects.toMatchObject(
        notEnqueued,
      );
      await driver.drain();
    }

    expect(attempts).toBe(3);
    expect(calls).toEqual([]);
    expect(stderr().filter((line) => line.level === "error").length).toBeLessThanOrEqual(attempts);
  });

  it("sends an engine factory failure to onFailure and leaves no unhandled rejection", async () => {
    const calls: string[] = [];
    const unhandled: unknown[] = [];
    const onUnhandled = (reason: unknown) => void unhandled.push(reason);
    const scenario = await ingestingScenario();
    captureStderr();
    const runtime = dbRuntime(t.db, [threeStepJob(calls)]);
    const createEngine = vi
      .fn(runtime.createEngine)
      .mockRejectedValueOnce(new Error("engine down"));
    const driver = new InlineDriver({ ...runtime, createEngine }, immediate);
    process.on("unhandledRejection", onUnhandled);

    try {
      await driver.enqueue([extractRequested(scenario.id, 1), extractRequested(scenario.id, 2)]);
      await driver.drain();
      await new Promise((resolve) => setTimeout(resolve, 20));
    } finally {
      process.off("unhandledRejection", onUnhandled);
    }

    expect(calls).toEqual([
      `onFailure:${JOB_FAILED_MESSAGE}`,
      "chunk",
      "extract-batch-01",
      "finalize",
    ]);
    expect((await errorEvents(scenario.id)).map((e) => e.data)).toEqual([
      { step: null, attempt: 1, message: JOB_FAILED_MESSAGE },
    ]);
    expect(unhandled).toEqual([]);
  });

  it("logs a failing onFailure and keeps draining the queue", async () => {
    const scenario = await ingestingScenario();
    const stderr = captureStderr();
    const calls: string[] = [];
    const fragile = threeStepJob(calls, {
      onFailure: async () => {
        throw new Error("cleanup failed");
      },
    });
    const driver = new InlineDriver(dbRuntime(t.db, [fragile]), immediate);
    driver.failOnce("chunk");

    await driver.enqueue([extractRequested(scenario.id, 1), extractRequested(scenario.id, 2)]);
    await driver.drain();

    expect(calls).toEqual(["chunk", "extract-batch-01", "finalize"]);
    expect(await errorEvents(scenario.id)).toHaveLength(1);
    expect(stderr()).toContainEqual(
      expect.objectContaining({
        level: "error",
        msg: "inline driver: onFailure failed",
        job: "extract-knowledge",
        eventId: eventIds.extract(scenario.id, 1),
      }),
    );
  });

  it("skips an event no definition handles", async () => {
    const stderr = captureStderr();
    const driver = new InlineDriver(dbRuntime(t.db, []), immediate);
    const runGroupId = "0192f1b4-0000-7000-8000-0000000000a1";

    await driver.enqueue(jobEvent("run/start.requested", { runGroupId }, "run-start:x"));
    await driver.drain();

    expect(stderr()).toContainEqual(
      expect.objectContaining({
        level: "warn",
        msg: "inline driver: no job definition for event",
        event: "run/start.requested",
        eventId: "run-start:x",
      }),
    );
  });
});
