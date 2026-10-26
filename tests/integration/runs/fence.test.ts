// tests/integration/runs/fence.test.ts — G7 ruling: a job of an earlier dispatch stops at its next gate after a resume
import { afterAll, beforeAll, describe, expect, it } from "vitest";

import { cancelRunGroup, resumeRunGroup } from "@/lib/engine";
import { roundNarrativesStep } from "@/lib/engine/narratives";
import { roundBatchStep } from "@/lib/engine/rounds/batch";
import { roundEventsStep } from "@/lib/engine/rounds/events";
import { roundSettleStep } from "@/lib/engine/rounds/settle";
import { failRun, finalizeRunStep } from "@/lib/engine/runs/finalize";
import { isStopped } from "@/lib/engine/runs/gates";
import { initRunStep } from "@/lib/engine/runs/init";

import { replicaSetup } from "../helpers/canonical";
import { createTestEngine, type TestEngine } from "../helpers/test-context";

describe("the dispatchCount fence (G7 ruling)", () => {
  let t: TestEngine;
  let runId = "";
  let groupId = "";
  beforeAll(async () => {
    t = await createTestEngine();
    ({ runId, groupId } = await replicaSetup(t.ctx));
    await t.ctx.repos.runs.claimDispatchSlots(1); // dispatch 1
    expect((await initRunStep(t.ctx, { runId, dispatchCount: 1 })).summary.stop).toBeNull();
    await cancelRunGroup(t.ctx, groupId);
    await resumeRunGroup(t.ctx, groupId);
    await t.ctx.repos.runs.claimDispatchSlots(1); // dispatch 2: the new job
    expect((await initRunStep(t.ctx, { runId, dispatchCount: 2 })).summary.stop).toBeNull();
  });
  afterAll(async () => t.close());

  it("treats a run of another dispatch as stopped", () => {
    expect([
      isStopped({ status: "running", cancelRequested: false, dispatchCount: 2 }, 1),
      isStopped({ status: "running", cancelRequested: false, dispatchCount: 2 }, 2),
      isStopped({ status: "running", cancelRequested: false, dispatchCount: 2 }),
    ]).toEqual([true, false, false]);
  });

  it("stops the old job at every run gate while the new job's run keeps running", async () => {
    const old = { runId, round: 1, dispatchCount: 1 };
    expect((await initRunStep(t.ctx, { runId, dispatchCount: 1 })).summary.stop).toBe("cancelled");
    expect((await roundEventsStep(t.ctx, old)).summary.stop).toBe("cancelled");
    expect((await roundBatchStep(t.ctx, { ...old, batch: 1 })).summary.stop).toBe("cancelled");
    expect((await roundSettleStep(t.ctx, old)).summary.stop).toBe("cancelled");
    expect((await roundNarrativesStep(t.ctx, old)).summary.stop).toBe("cancelled");
    expect(
      (await finalizeRunStep(t.ctx, { runId, stop: null, dispatchCount: 1 })).summary.status,
    ).toBe("running");
    expect((await t.ctx.repos.runs.findById(runId))?.status).toBe("running");
  });

  it("never fails the new dispatch from the old job's onFailure", async () => {
    expect(
      await failRun(t.ctx, {
        runId,
        dispatchCount: 1,
        error: { code: "INTERNAL", message: "old job died" },
      }),
    ).toEqual({ reportId: null, dispatchCount: 1, fenced: true });
    expect((await t.ctx.repos.runs.findById(runId))?.status).toBe("running");
  });
});
