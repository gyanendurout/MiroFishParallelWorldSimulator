import { afterAll, describe, expect, it } from "vitest";

import { closeDatabase, getDb } from "@/lib/db/client";
import { getRepositories } from "@/lib/db/repositories";
import type { JobDriver, JobEvent } from "@/lib/jobs/driver";
import { dispatchQueuedRuns } from "@/lib/jobs/dispatch";
import { progressFor } from "@/lib/jobs/progress";

import { makeRunFixture, makeScenario } from "../helpers/factories";

function recordingDriver(): { driver: JobDriver; sent: JobEvent[] } {
  const sent: JobEvent[] = [];
  const driver: JobDriver = {
    kind: "inline",
    enqueue: async (events) => void sent.push(...[events].flat()),
    requestCancel: async () => undefined,
  };
  return { driver, sent };
}

/** The defaults production uses: the process-wide database (getDb) and the env (getEnv). */
describe("job modules without injected dependencies", () => {
  afterAll(() => closeDatabase());

  it("sends nothing when no replica waits", async () => {
    const { driver, sent } = recordingDriver();

    await expect(dispatchQueuedRuns(driver)).resolves.toEqual([]);
    expect(sent).toEqual([]);
  });

  it("dispatches at most MAX_CONCURRENT_RUNS (3) replicas on the process-wide database", async () => {
    const { runs } = await makeRunFixture(await getDb(), { replicas: 4 });
    const { driver, sent } = recordingDriver();
    const first = runs.slice(0, 3).map((run) => run.id);

    const dispatched = await dispatchQueuedRuns(driver);

    expect(dispatched).toEqual(first);
    expect(sent.map((e) => e.id)).toEqual(first.map((id) => `run-replica:${id}:1`));
  });

  it("writes progress through progressFor", async () => {
    const repos = await getRepositories();
    const scenario = await makeScenario(await getDb());
    await repos.scenarios.transition(scenario.id, "ingesting");

    await progressFor({ kind: "scenario", id: scenario.id }).update({
      phase: "chunk",
      done: 1,
      total: 3,
    });

    expect((await repos.scenarios.findById(scenario.id))?.progress).toMatchObject({
      phase: "chunk",
      done: 1,
      total: 3,
    });
  });
});
