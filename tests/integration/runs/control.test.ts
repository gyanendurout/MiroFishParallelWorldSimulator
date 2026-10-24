import { afterAll, beforeAll, describe, expect, it } from "vitest";

import { cancelRunGroup, resumeRunGroup } from "@/lib/engine/runs/control";
import { NotFoundError } from "@/lib/utils/errors";

import { replicaSetup } from "../helpers/canonical";
import { createTestEngine, type TestEngine } from "../helpers/test-context";

describe("cancel and resume of queued replicas (DM §8.3)", () => {
  let t: TestEngine;
  beforeAll(async () => {
    t = await createTestEngine();
  });
  afterAll(async () => t.close());

  it("cancels every unfinished replica once, signals none that never started, and resume re-queues them all", async () => {
    const { groupId, runIds } = await replicaSetup(t.ctx, { replicas: 2 });
    const cancelled = await cancelRunGroup(t.ctx, groupId);
    expect([cancelled.status, [...cancelled.cancelledRunIds].sort(), cancelled.signalRunIds]).toEqual(["cancelled", [...runIds].sort(), []]);
    expect(await cancelRunGroup(t.ctx, groupId)).toEqual({ status: "cancelled", cancelledRunIds: [], signalRunIds: [] });
    const group = await t.ctx.repos.runGroups.findById(groupId);
    expect(group?.completedAt).not.toBeNull();

    const resumed = await resumeRunGroup(t.ctx, groupId);
    expect([resumed.status, [...resumed.resumedRunIds].sort()]).toEqual(["queued", [...runIds].sort()]);
    for (const id of runIds) expect(await t.ctx.repos.runs.findById(id)).toMatchObject({ status: "queued", cancelRequested: false, completedAt: null, partialReason: null });
    expect((await t.ctx.repos.runGroups.findById(groupId))?.completedAt).toBeNull();
    expect(await resumeRunGroup(t.ctx, groupId)).toEqual({ status: "queued", resumedRunIds: [] });
  });

  it("refuses an unknown group", async () => {
    await expect(cancelRunGroup(t.ctx, "00000000-0000-4000-8000-000000000000")).rejects.toBeInstanceOf(NotFoundError);
    await expect(resumeRunGroup(t.ctx, "00000000-0000-4000-8000-000000000000")).rejects.toBeInstanceOf(NotFoundError);
  });

  it("skips a replica that a concurrent finalize already completed instead of aborting the cancel, and a double resume is a no-op", async () => {
    const { groupId, runIds } = await replicaSetup(t.ctx, { replicas: 2 });
    const [first, second] = runIds as [string, string];
    await t.ctx.repos.runs.transition(first, "running", {});
    const stale = await t.ctx.repos.runs.listByGroup(groupId);
    await t.ctx.repos.runs.transition(first, "completed", { completedAt: t.ctx.clock.now(), digest: "d" });
    let reads = 0;
    const staleCtx = { ...t.ctx, repos: { ...t.ctx.repos, transaction: <T>(fn: (tx: typeof t.ctx.repos) => Promise<T>) => t.ctx.repos.transaction((tx) => fn({ ...tx, runs: { ...tx.runs, listByGroup: async (id: string) => (reads++ === 0 ? stale : tx.runs.listByGroup(id)) } })) } };
    const out = await cancelRunGroup(staleCtx, groupId);
    expect(out.cancelledRunIds).toEqual([second]);
    expect((await t.ctx.repos.runs.findById(first))?.status).toBe("completed");
    expect((await t.ctx.repos.runs.findById(second))?.status).toBe("cancelled");
    expect((await resumeRunGroup(t.ctx, groupId)).resumedRunIds).toEqual([second]);
    expect((await resumeRunGroup(t.ctx, groupId)).resumedRunIds).toEqual([]);
  });
});
