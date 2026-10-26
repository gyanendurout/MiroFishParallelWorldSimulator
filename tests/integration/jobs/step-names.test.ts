// tests/integration/jobs/step-names.test.ts — run-simulation under both drivers (ENGINE §21.2 invariant 5, API §6.3, FR-MOCK-05)
import { InngestTestEngine } from "@inngest/test";
import { Inngest } from "inngest";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

import { runDigest } from "@/lib/engine/runs/digest";
import { toInngestFunction } from "@/lib/jobs/drivers/inngest";
import { eventIds, jobEvent } from "@/lib/jobs/events";
import { runSimulation } from "@/lib/jobs/functions/run-simulation";

import { replicaSetup } from "../helpers/canonical";
import {
  createTestJobs,
  recordingDriver,
  stepLog,
  testJobEngine,
  testProgress,
} from "../helpers/jobs";
import { createTestEngine, type TestEngine } from "../helpers/test-context";

const STEPS = [
  "init",
  ...[1, 2, 3].flatMap((r) => [`round-0${r}-events`, `round-0${r}-batch-01`, `round-0${r}-settle`]),
  "round-03-narratives",
  "finalize",
];
const client = new Inngest({ id: "pws-test", isDev: true });

describe("run-simulation under both drivers (FR-MOCK-05)", () => {
  let inline: TestEngine;
  let inngest: TestEngine;
  let inlineRunId = "";
  beforeAll(async () => {
    [inline, inngest] = await Promise.all([createTestEngine(), createTestEngine()]);
  });
  afterAll(async () => {
    await Promise.all([inline.close(), inngest.close()]);
  });

  it("logs the documented steps on the inline driver, completes the group and dispatches again through the follow-up", async () => {
    const { runId, groupId } = await replicaSetup(inline.ctx);
    inlineRunId = runId;
    const jobs = createTestJobs(inline);
    await jobs.enqueue(
      jobEvent("run/start.requested", { runGroupId: groupId }, eventIds.runStart(groupId)),
    );
    await jobs.drain();
    expect([
      await stepLog(inline, "run", runId, "step.started"),
      await stepLog(inline, "run", runId, "step.completed"),
    ]).toEqual([STEPS, STEPS]);
    expect(await stepLog(inline, "run_group", groupId, "step.completed")).toEqual([
      "dispatch",
      "dispatch",
    ]);
    expect([
      (await inline.ctx.repos.runs.findById(runId))?.status,
      (await inline.ctx.repos.runGroups.findById(groupId))?.status,
    ]).toEqual(["completed", "completed"]);
  });

  it("names the same steps under @inngest/test, sends the follow-ups once and reaches the same digest", async () => {
    const { runId, groupId } = await replicaSetup(inngest.ctx);
    await inngest.ctx.repos.runs.claimDispatchSlots(1);
    const driver = recordingDriver();
    const fn = toInngestFunction(client, runSimulation, {
      createEngine: async () => testJobEngine(inngest, () => driver),
      createProgress: testProgress(inngest),
    });
    // step.sendEvent would call an Inngest server: answer that one step from mocked state (@inngest/test `steps`).
    const run = new InngestTestEngine({
      function: fn,
      events: [
        {
          name: "run/replica.requested",
          data: { runGroupId: groupId, runId, resume: false, dispatchCount: 1 },
        },
      ],
      steps: [{ id: "follow-ups", handler: () => ({ ids: [] }) }],
    });
    const { result, ctx } = await run.execute();
    const names = (ctx.step.run as unknown as { mock: { calls: unknown[][] } }).mock.calls.map(
      (c) => c[0],
    );
    expect(result).toEqual({ status: "completed" });
    expect([...new Set(names)]).toEqual(STEPS);
    expect(ctx.step.sendEvent).toHaveBeenCalledWith("follow-ups", [
      expect.objectContaining({ name: "run/start.requested", id: `run-followup:${runId}:1` }),
    ]);
    expect(await runDigest(inngest.ctx, runId)).toBe(await runDigest(inline.ctx, inlineRunId));
  });
});
