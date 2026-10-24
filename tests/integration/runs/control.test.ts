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
});
