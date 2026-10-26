// tests/integration/jobs/fence.test.ts — G7 ruling end to end: an old job still running after cancel + resume stops at its next gate
import { describe, expect, it } from "vitest";

import type { AiClient } from "@/lib/ai/types";
import { cancelRunGroup, resumeRunGroup } from "@/lib/engine";
import { initRunStep } from "@/lib/engine/runs/init";
import { eventIds, jobEvent } from "@/lib/jobs/events";

import { replicaSetup } from "../helpers/canonical";
import { createTestJobs, stepLog } from "../helpers/jobs";
import { completeReplica } from "../helpers/run-replica";
import { createTestEngine, type TestEngine } from "../helpers/test-context";

/** While the old job is inside `round-02-batch-01`, the user cancels and resumes, and the new dispatch's init runs. */
function resumeMidStep(
  t: TestEngine,
  ids: { readonly runId: string; readonly groupId: string },
): AiClient {
  let fired = false;
  return {
    provider: t.ctx.ai.provider,
    structured: async (args) => {
      if (!fired && args.stepId === "round-02-batch-01") {
        fired = true;
        await cancelRunGroup(t.ctx, ids.groupId);
        await resumeRunGroup(t.ctx, ids.groupId);
        await t.ctx.repos.runs.claimDispatchSlots(1); // dispatch 2
        await initRunStep(t.ctx, { runId: ids.runId, dispatchCount: 2 }); // the new job is running
      }
      return t.ctx.ai.structured(args);
    },
  };
}

describe("the dispatch fence through the jobs (G7 ruling)", { timeout: 240_000 }, () => {
  it("stops the old job at its next gate, never fails the new dispatch, and the new job reaches the uninterrupted digest", async () => {
    const [base, t] = await Promise.all([createTestEngine(), createTestEngine()]);
    const baseline = await replicaSetup(base.ctx);
    await completeReplica(base.ctx, baseline.runId);
    const ids = await replicaSetup(t.ctx);
    await t.ctx.repos.runs.claimDispatchSlots(1); // dispatch 1
    const old = createTestJobs({ ctx: { ...t.ctx, ai: resumeMidStep(t, ids) }, db: t.db });
    await old.enqueue(
      jobEvent(
        "run/replica.requested",
        { runGroupId: ids.groupId, runId: ids.runId, resume: false, dispatchCount: 1 },
        eventIds.runReplica(ids.runId, 1),
      ),
    );
    await old.drain();
    const afterOld = await t.ctx.repos.runs.findById(ids.runId);
    expect([afterOld?.status, afterOld?.dispatchCount, afterOld?.error]).toEqual([
      "running",
      2,
      null,
    ]);
    const oldSteps = await stepLog(t, "run", ids.runId, "step.started");
    // the in-flight batch writes nothing (the fence inside its transaction) and returns stop: cancelled; no settle, no finalize
    expect(oldSteps.at(-1)).toBe("round-02-batch-01");
    const fresh = createTestJobs(t);
    await fresh.enqueue(
      jobEvent(
        "run/replica.requested",
        { runGroupId: ids.groupId, runId: ids.runId, resume: true, dispatchCount: 2 },
        eventIds.runReplica(ids.runId, 2),
      ),
    );
    await fresh.drain();
    const done = await t.ctx.repos.runs.findById(ids.runId);
    expect([done?.status, done?.digest]).toEqual([
      "completed",
      (await base.ctx.repos.runs.findById(baseline.runId))?.digest,
    ]);
    expect(
      (await t.ctx.repos.jobEvents.list({ refType: "run", refId: ids.runId, limit: 1000 })).filter(
        (e) => e.level === "error",
      ),
    ).toEqual([]);
    await Promise.all([base.close(), t.close()]);
  });
});
