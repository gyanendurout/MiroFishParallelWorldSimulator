// tests/integration/jobs/run-dispatch.test.ts — the dispatcher through the jobs (API §6.4, D55) and the control helpers
import { afterEach, describe, expect, it, vi } from "vitest";

import { clearEnvCache } from "@/lib/config/env";
import { cancelGroupJobs, resumeGroupJobs } from "@/lib/jobs/control";
import { eventIds, jobEvent } from "@/lib/jobs/events";

import { replicaSetup } from "../helpers/canonical";
import { createTestJobs, recordingDriver, stepLog } from "../helpers/jobs";
import { createTestEngine } from "../helpers/test-context";

async function oneSlot() {
  vi.stubEnv("MAX_CONCURRENT_RUNS", "1");
  clearEnvCache();
  const t = await createTestEngine();
  const setup = await replicaSetup(t.ctx, { replicas: 2 });
  return { t, ...setup, jobs: createTestJobs(t) };
}

describe("dispatch through the follow-ups (API §6.4, D55)", () => {
  afterEach(() => {
    vi.unstubAllEnvs();
    clearEnvCache();
  });

  it("at MAX_CONCURRENT_RUNS = 1 starts the second replica only from the first one's follow-up", async () => {
    const { t, groupId, runIds, jobs } = await oneSlot();
    await jobs.enqueue(
      jobEvent("run/start.requested", { runGroupId: groupId }, eventIds.runStart(groupId)),
    );
    await jobs.drain();
    const [first, second] = await Promise.all(
      runIds.map((id) => t.ctx.repos.jobEvents.list({ refType: "run", refId: id, limit: 1000 })),
    );
    const finalized =
      first?.find((e) => e.code === "step.completed" && e.stepId === "finalize")?.seq ?? Infinity;
    expect(
      Math.min(...(second ?? []).filter((e) => e.code === "step.started").map((e) => e.seq)),
    ).toBeGreaterThan(finalized);
    expect(await stepLog(t, "run_group", groupId, "step.completed")).toEqual([
      "dispatch",
      "dispatch",
      "dispatch",
    ]);
    expect(
      (await t.ctx.repos.runs.listByGroup(groupId)).map((r) => [r.status, r.dispatchCount]),
    ).toEqual([
      ["completed", 1],
      ["completed", 1],
    ]);
    await t.close();
  });

  it("dispatches the next replica from a failed replica's onFailure, with exactly one error event", async () => {
    const { t, groupId, runIds, jobs } = await oneSlot();
    jobs.failOnce("round-02-batch-01");
    await jobs.enqueue(
      jobEvent("run/start.requested", { runGroupId: groupId }, eventIds.runStart(groupId)),
    );
    await jobs.drain();
    expect((await t.ctx.repos.runs.listByGroup(groupId)).map((r) => r.status)).toEqual([
      "failed",
      "completed",
    ]);
    expect((await t.ctx.repos.runGroups.findById(groupId))?.status).toBe("completed_partial");
    const errors = (
      await t.ctx.repos.jobEvents.list({ refType: "run", refId: runIds[0] ?? "", limit: 1000 })
    ).filter((e) => e.code === "error");
    expect(errors.map((e) => e.data)).toEqual([
      {
        step: "round-02-batch-01",
        attempt: 1,
        message: "Injected failure at step round-02-batch-01",
      },
    ]);
    await t.close();
  });

  it("cancels with a signal per started replica, then dispatches; resumes and dispatches again with a new dispatch count", async () => {
    const t = await createTestEngine();
    const { groupId, runIds } = await replicaSetup(t.ctx, { replicas: 2 });
    const driver = recordingDriver();
    await t.ctx.repos.runs.claimDispatchSlots(1); // replica 1 dispatched, replica 2 still waiting
    const cancelled = await cancelGroupJobs({ ctx: t.ctx, driver, db: t.db }, groupId);
    expect([cancelled.cancelledRunIds, driver.cancels]).toEqual([runIds, [runIds[0]]]);
    expect(driver.sent).toEqual([]); // nothing left to dispatch
    const resumed = await resumeGroupJobs({ ctx: t.ctx, driver, db: t.db }, groupId);
    expect(resumed.resumedRunIds).toEqual(runIds);
    expect(driver.sent.map((e) => e.id)).toEqual([
      `run-replica:${runIds[0]}:2`,
      `run-replica:${runIds[1]}:1`,
    ]);
    await t.close();
  });
});
