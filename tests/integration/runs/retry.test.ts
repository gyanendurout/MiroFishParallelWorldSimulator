// tests/integration/runs/retry.test.ts — TESTING §7 (inline half; D47): a batch that fails once, then Resume
import { describe, expect, it } from "vitest";

import { resumeRunGroup } from "@/lib/engine";
import { runDigest } from "@/lib/engine/runs/digest";
import { dispatchQueuedRuns } from "@/lib/jobs/dispatch";
import { eventIds, jobEvent } from "@/lib/jobs/events";

import { replicaSetup } from "../helpers/canonical";
import { createTestJobs, stepLog } from "../helpers/jobs";
import { completeReplica } from "../helpers/run-replica";
import { createTestEngine } from "../helpers/test-context";

describe("a failed batch step under the inline driver (FR-RUN-13, FR-RUN-15)", () => {
  it("fails the replica at round-02-batch-01, and Resume recomputes round 2 to the uninterrupted digest", async () => {
    const [base, t] = await Promise.all([createTestEngine(), createTestEngine()]);
    const baseline = await replicaSetup(base.ctx);
    await completeReplica(base.ctx, baseline.runId);
    const { runId, groupId } = await replicaSetup(t.ctx);
    const jobs = createTestJobs(t);
    jobs.failOnce("round-02-batch-01");
    await jobs.enqueue(jobEvent("run/start.requested", { runGroupId: groupId }, eventIds.runStart(groupId)));
    await jobs.drain();
    expect([(await t.ctx.repos.runs.findById(runId))?.status, (await t.ctx.repos.runGroups.findById(groupId))?.status]).toEqual(["failed", "failed"]);
    expect((await resumeRunGroup(t.ctx, groupId)).resumedRunIds).toEqual([runId]);
    await dispatchQueuedRuns(jobs, { db: t.db }); // dispatch 2: event id run-replica:<id>:2
    await jobs.drain();
    const steps = await stepLog(t, "run", runId, "step.started");
    expect(steps.slice(steps.lastIndexOf("init"))).toEqual(["init", "round-02-events", "round-02-batch-01", "round-02-settle", "round-03-events", "round-03-batch-01", "round-03-settle", "round-03-narratives", "finalize"]);
    expect([(await t.ctx.repos.runs.findById(runId))?.status, await runDigest(t.ctx, runId)]).toEqual(["completed", await runDigest(base.ctx, baseline.runId)]);
    await Promise.all([base.close(), t.close()]);
  });
});
