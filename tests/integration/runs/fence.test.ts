// tests/integration/runs/fence.test.ts — G7 ruling: a job of an earlier dispatch stops at its next gate after a resume
import { afterAll, beforeAll, describe, expect, it } from "vitest";

import type { AiClient } from "@/lib/ai/types";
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

describe("the fence inside a step's write transaction (review C1)", () => {
  it("writes nothing when a newer dispatch takes the run while the batch's model calls are in flight", async () => {
    const t = await createTestEngine();
    const { runId, groupId } = await replicaSetup(t.ctx);
    await t.ctx.repos.runs.claimDispatchSlots(1);
    await initRunStep(t.ctx, { runId, dispatchCount: 1 });
    await roundEventsStep(t.ctx, { runId, round: 1, dispatchCount: 1 });
    let fired = false;
    const ai: AiClient = {
      provider: t.ctx.ai.provider,
      structured: async (args) => {
        if (!fired) {
          fired = true;
          await cancelRunGroup(t.ctx, groupId);
          await resumeRunGroup(t.ctx, groupId);
          await t.ctx.repos.runs.claimDispatchSlots(1);
          await initRunStep(t.ctx, { runId, dispatchCount: 2 });
        }
        return t.ctx.ai.structured(args);
      },
    };
    const out = await roundBatchStep({ ...t.ctx, ai }, { runId, round: 1, batch: 1, dispatchCount: 1 });
    const posts = await t.ctx.repos.posts.listInRounds({ worldId: (await t.ctx.repos.runs.findById(runId))?.worldId ?? "", runId, fromRound: 1, toRound: 1 });
    const [round1] = await t.ctx.repos.runRounds.listRange(runId, { from: 1, to: 1 });
    expect([out.summary.stop, posts.filter((p) => p.kind !== "event").length, round1?.completedBatches]).toEqual(["cancelled", 0, 0]);
    expect((await finalizeRunStep(t.ctx, { runId, stop: null, dispatchCount: 1 })).summary).toMatchObject({ fenced: true, reportId: null });
    await t.close();
  });
});
