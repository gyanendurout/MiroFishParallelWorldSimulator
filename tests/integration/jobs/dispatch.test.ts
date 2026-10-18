import { afterAll, afterEach, beforeAll, describe, expect, it } from "vitest";

import { createRepositories, type Repositories } from "@/lib/db/repositories";
import { createTestDb, type TestDatabase } from "@/lib/db/test-db";
import type { JobDriver, JobEvent } from "@/lib/jobs/driver";
import { dispatchQueuedRuns } from "@/lib/jobs/dispatch";
import { createProgressReporter, isStalled } from "@/lib/jobs/progress";

import { NOW, makeRunFixture } from "../helpers/factories";

function recordingDriver(): { driver: JobDriver; sent: JobEvent[] } {
  const sent: JobEvent[] = [];
  const driver: JobDriver = {
    kind: "inline",
    enqueue: async (events) => void sent.push(...[events].flat()),
    requestCancel: async () => undefined,
  };
  return { driver, sent };
}

describe("dispatcher and progress (API.md sections 5.1 and 6.4)", () => {
  let t: TestDatabase;
  let repos: Repositories;

  beforeAll(async () => {
    t = await createTestDb();
    repos = createRepositories(t.db);
  });
  afterEach(() => t.reset());
  afterAll(() => t.close());

  it("dispatches one replica at a time with MAX_CONCURRENT_RUNS = 1 and re-announces it with the same id", async () => {
    const { runs } = await makeRunFixture(t.db, { replicas: 2 });
    const { driver, sent } = recordingDriver();

    const first = await dispatchQueuedRuns(driver, { db: t.db, maxConcurrentRuns: 1 });
    const second = await dispatchQueuedRuns(driver, { db: t.db, maxConcurrentRuns: 1 });

    expect(first).toEqual([runs[0]?.id]);
    expect(second).toEqual([]);
    expect(sent.map((e) => e.id)).toEqual([
      `run-replica:${runs[0]?.id}:1`,
      `run-replica:${runs[0]?.id}:1`,
    ]);
  });

  it("hands the next slot to the waiting replica when the first finishes", async () => {
    const { runs } = await makeRunFixture(t.db, { replicas: 2 });
    const { driver, sent } = recordingDriver();
    const [a, b] = runs;
    if (!a || !b) throw new Error("runs missing");

    await dispatchQueuedRuns(driver, { db: t.db, maxConcurrentRuns: 1 });
    await repos.runs.transition(a.id, "running");
    await repos.runs.transition(a.id, "completed");
    const next = await dispatchQueuedRuns(driver, { db: t.db, maxConcurrentRuns: 1 });

    expect(next).toEqual([b.id]);
    expect(sent.at(-1)).toMatchObject({
      name: "run/replica.requested",
      data: { runId: b.id, resume: false },
    });
  });

  it("counts queued and running replicas for the MAX_QUEUED_RUNS check (API.md section 1.6)", async () => {
    const { runs } = await makeRunFixture(t.db, { replicas: 3 });
    await repos.runs.transition(runs[0]?.id ?? "", "running");
    await repos.runs.transition(runs[1]?.id ?? "", "cancelled");

    expect(await repos.runs.countActive()).toBe(2);
  });

  it("writes run progress with a bumped version and skips debug events at LOG_LEVEL=info", async () => {
    const { runs } = await makeRunFixture(t.db);
    const run = runs[0];
    if (!run) throw new Error("run missing");
    const progress = createProgressReporter({
      getDb: async () => t.db,
      subject: { kind: "run", id: run.id },
      logLevel: "info",
      now: () => NOW,
    });

    await progress.update({ phase: "init", message: "Starting" });
    await progress.log("debug", "step.started", "hidden");
    await progress.log("warn", "cost.cap_reached", "Cap reached", { capUsd: 2 });
    const events = await repos.jobEvents.listByRun(run.id, { limit: 10 });

    expect((await repos.runs.findById(run.id))?.progress).toMatchObject({
      phase: "init",
      version: 1,
      message: "Starting",
    });
    expect(events.map((e) => [e.code, e.refType, e.runId])).toEqual([
      ["cost.cap_reached", "run", run.id],
    ]);
  });

  it("flags a running replica whose progress is older than 5 minutes as stalled", () => {
    const updatedAt = new Date(NOW.getTime() - 6 * 60_000);

    expect(isStalled({ status: "running", updatedAt }, NOW)).toBe(true);
    expect(isStalled({ status: "queued", updatedAt }, NOW)).toBe(false);
    expect(isStalled({ status: "running", updatedAt: NOW }, NOW)).toBe(false);
  });
});
