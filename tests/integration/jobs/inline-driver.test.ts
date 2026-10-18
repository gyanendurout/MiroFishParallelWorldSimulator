import { afterAll, afterEach, beforeAll, describe, expect, it } from "vitest";

import { createRepositories, type Repositories } from "@/lib/db/repositories";
import { createTestDb, type TestDatabase } from "@/lib/db/test-db";
import type { JobDefinition } from "@/lib/jobs/driver";
import { InlineDriver } from "@/lib/jobs/drivers/inline";
import { eventIds, jobEvent } from "@/lib/jobs/events";

import { makeScenario } from "../helpers/factories";
import { dbRuntime, threeStepJob } from "./helpers";

const immediate = (task: () => Promise<void>): void => void task();

describe("InlineDriver (API.md section 6.5)", () => {
  let t: TestDatabase;
  let repos: Repositories;

  beforeAll(async () => {
    t = await createTestDb();
    repos = createRepositories(t.db);
  });
  afterEach(() => t.reset());
  afterAll(() => t.close());

  async function ingestingScenario() {
    const scenario = await makeScenario(t.db);
    await repos.scenarios.transition(scenario.id, "ingesting");
    return scenario;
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
});
