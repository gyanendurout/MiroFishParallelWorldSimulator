import { describe, expect, it, vi } from "vitest";

import { POST as cancel } from "@/app/api/run-groups/[id]/cancel/route";
import { POST as resume } from "@/app/api/run-groups/[id]/resume/route";
import { GET } from "@/app/api/run-groups/[id]/route";
import { POST as createRunGroupRoute } from "@/app/api/run-groups/route";
import type { RunGroupStatusDto } from "@/features/runs/queries";
import { getRepositories } from "@/lib/db/repositories";
import { dispatchQueuedRuns } from "@/lib/jobs/dispatch";
import { getJobDriver } from "@/lib/jobs/driver";

import { holdJobs, setupApiDatabase } from "../helpers/api-db";
import { finishedRunGroup, readyWorld } from "../helpers/fixtures";
import { call, dataOf, errorOf } from "../helpers/route";

setupApiDatabase();
const at = (id: string) => ({ params: { id }, method: "POST" });

/** Builds the world first (its jobs must run), then holds jobs so the new group's 3 replicas stay queued. */
async function queuedGroup(): Promise<{
  readonly id: string;
  readonly enqueue: ReturnType<typeof holdJobs>;
}> {
  const { worldId } = await readyWorld();
  const enqueue = holdJobs();
  const json = {
    worldId,
    variant: { label: "$249" },
    config: { schedule: { kind: "custom", hours: [12, 12] } },
    events: [],
  };
  const created = await call(createRunGroupRoute, "/api/run-groups", { json });
  return { id: dataOf<{ runGroup: { id: string } }>(created, 201).runGroup.id, enqueue };
}

describe("GET /api/run-groups/:id (R16)", () => {
  it("returns a finished group with its stored aggregate, auto-report, rounds and segment colours, and 304 on an unchanged poll", async () => {
    const { runGroupId } = await finishedRunGroup();
    const res = await call(GET, "", { params: { id: runGroupId } });
    const view = dataOf<RunGroupStatusDto>(res);
    expect(view.runGroup.status).toBe("completed");
    expect(view.runs).toEqual([
      expect.objectContaining({ status: "completed", currentRound: 2, totalRounds: 2 }),
    ]);
    expect([view.aggregate === null, view.events, view.reports.length]).toEqual([false, [], 1]);
    expect(view.rounds).toEqual([
      { round: 1, startMinute: 540, hours: 12 },
      { round: 2, startMinute: 1260, hours: 12 },
    ]);
    expect(view.segments.length).toBeGreaterThanOrEqual(4);
    expect(view.segments.map((segment) => segment.colorSlot)).toContain(1);
    expect(
      (
        await call(GET, "", {
          params: { id: runGroupId },
          headers: { "if-none-match": res.headers.get("etag") ?? "" },
        })
      ).status,
    ).toBe(304);
  });

  it("answers 200 with the old ETag once a report is added or a job event is appended", async () => {
    const { runGroupId, scenarioId } = await finishedRunGroup();
    const first = await call(GET, "", { params: { id: runGroupId } });
    const stale = { "if-none-match": first.headers.get("etag") ?? "" };
    const repos = await getRepositories();
    await repos.reports.insert({
      scenarioId,
      runGroupId,
      template: "market_pulse",
      title: "Second",
      isMock: true,
      promptVersion: "report-section@1",
      seed: 1001,
    });
    const afterReport = await call(GET, "", { params: { id: runGroupId }, headers: stale });
    expect(afterReport.status).toBe(200);
    const current = { "if-none-match": afterReport.headers.get("etag") ?? "" };
    await repos.jobEvents.append({
      scenarioId,
      refType: "run_group",
      refId: runGroupId,
      level: "info",
      code: "test.note",
      message: "note",
    });
    const afterEvent = await call(GET, "", { params: { id: runGroupId }, headers: current });
    expect(afterEvent.status).toBe(200);
  });

  it("shows a queued group without an aggregate and 404s unknown ids", async () => {
    const { id } = await queuedGroup();
    expect(dataOf<RunGroupStatusDto>(await call(GET, "", { params: { id } }))).toMatchObject({
      runGroup: { status: "queued" },
      aggregate: null,
    });
    errorOf(
      await call(GET, "", { params: { id: "0192f1c4-0000-7000-8000-000000000999" } }),
      404,
      "NOT_FOUND",
    );
  });
});

describe("POST cancel and resume (R17, R18)", () => {
  it("cancels every unfinished replica at once, is idempotent, then resumes them", async () => {
    const { id } = await queuedGroup();
    expect(dataOf(await call(cancel, "", at(id)))).toEqual({
      runGroup: { id, status: "cancelled" },
      cancelled: 3,
    });
    expect(dataOf(await call(cancel, "", at(id)))).toMatchObject({ cancelled: 0 });
    expect(dataOf<{ resumed: string[] }>(await call(resume, "", at(id)), 202).resumed).toHaveLength(
      3,
    );
    expect(errorOf(await call(resume, "", at(id)), 409, "CONFLICT").details).toMatchObject({
      reason: "nothing_to_resume",
    });
  });

  it("signals the driver for dispatched replicas", async () => {
    const { id } = await queuedGroup();
    const requestCancel = vi.spyOn(getJobDriver(), "requestCancel");
    await dispatchQueuedRuns(getJobDriver()); // marks the 3 replicas dispatched (MAX_CONCURRENT_RUNS = 3); sends are held
    dataOf(await call(cancel, "", at(id)));
    const runIds = (await (await getRepositories()).runs.listByGroup(id)).map((run) => run.id);
    expect(requestCancel.mock.calls.map(([target]) => target.runId).toSorted()).toEqual(
      runIds.toSorted(),
    );
  });

  it("answers 503 when the dispatcher cannot hand out the resumed replicas", async () => {
    const { id } = await queuedGroup();
    dataOf(await call(cancel, "", at(id)));
    vi.spyOn(getJobDriver(), "enqueue").mockRejectedValue(new Error("queue down"));
    errorOf(await call(resume, "", at(id)), 503, "INTERNAL");
  });
});
