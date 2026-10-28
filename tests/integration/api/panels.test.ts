import { beforeAll, describe, expect, it } from "vitest";

import { GET as getInterview } from "@/app/api/interviews/[id]/route";
import { POST as retry } from "@/app/api/interviews/[id]/retry/route";
import { POST } from "@/app/api/interviews/panel/route";
import { GET as exportRoute } from "@/app/api/reports/[id]/export/route";
import { POST as createRunGroupRoute } from "@/app/api/run-groups/route";
import { getRepositories } from "@/lib/db/repositories";
import type { InterviewSummaryDto, PanelInterviewDto } from "@/lib/engine/schemas/dto";

import { drainJobs, holdJobs, setupApiDatabase } from "../helpers/api-db";
import { TINY_RUN, finishedRunGroup } from "../helpers/fixtures";
import { call, dataOf, errorOf } from "../helpers/route";

setupApiDatabase("all");
let fixture: Awaited<ReturnType<typeof finishedRunGroup>>;
beforeAll(async () => {
  fixture = await finishedRunGroup();
});
const SCALE = {
  id: "likely",
  type: "scale",
  text: "How likely are you to buy the Kestrel Apex?",
  scale: { min: 1, max: 5, anchors: ["Not at all", "Very likely"] },
};
const PSM = {
  id: "psm",
  type: "price_psm",
  text: "At what prices would this paddle feel too cheap, a bargain, getting expensive and too expensive?",
};
type Created = { interview: InterviewSummaryDto; estimate: { calls: number; usd: number } };
const create = (json: Record<string, unknown>) =>
  call(POST, "/api/interviews/panel", {
    json: {
      runGroupId: fixture.runGroupId,
      selection: { mode: "all" },
      questions: [SCALE],
      ...json,
    },
  });
const view = async (id: string, include?: string) =>
  dataOf<{ interview: PanelInterviewDto }>(
    await call(getInterview, "", { params: { id }, query: include ? { include } : {} }),
  ).interview;

describe("POST /api/interviews/panel (R27)", () => {
  it("queues a panel over every population agent with an estimate and emits panel:<id>:1", async () => {
    const enqueue = holdJobs();
    const created = dataOf<Created>(await create({}), 201);
    expect(created.interview).toMatchObject({
      kind: "panel",
      status: "queued",
      runGroupId: fixture.runGroupId,
      agentId: null,
    });
    expect(created.estimate.calls).toBeGreaterThan(0);
    expect(enqueue).toHaveBeenCalledWith({
      name: "interview/panel.requested",
      id: `panel:${created.interview.id}:1`,
      data: { interviewId: created.interview.id },
    });
    const stored = await (await getRepositories()).interviews.findById(created.interview.id);
    expect(stored?.seedOrdinal).toBe(0);
    const total = (await view(created.interview.id)).progress.total;
    expect(total).toBeGreaterThanOrEqual(10);
  });

  it("gives each panel of a replica the next seed ordinal", async () => {
    holdJobs();
    const first = dataOf<Created>(await create({ selection: { mode: "random", k: 5 } }), 201);
    const second = dataOf<Created>(await create({ selection: { mode: "random", k: 5 } }), 201);
    const repos = await getRepositories();
    const a = await repos.interviews.findById(first.interview.id);
    const b = await repos.interviews.findById(second.interview.id);
    expect((b?.seedOrdinal ?? 0) - (a?.seedOrdinal ?? 0)).toBe(1);
    expect(a?.agentIds).toHaveLength(5);
  });

  it("gives racing panels distinct ordinals by retrying the loser", async () => {
    holdJobs();
    const results = await Promise.all([
      create({ selection: { mode: "random", k: 3 } }),
      create({ selection: { mode: "random", k: 3 } }),
    ]);
    const ids = results.map((res) => dataOf<Created>(res, 201).interview.id);
    const repos = await getRepositories();
    const ordinals = await Promise.all(
      ids.map(async (id) => (await repos.interviews.findById(id))?.seedOrdinal),
    );
    expect(new Set(ordinals).size).toBe(2);
  });

  it("maps a per-segment quota onto the engine and stores the agents drawn", async () => {
    holdJobs();
    const created = dataOf<Created>(
      await create({ selection: { mode: "quota", perSegment: { COMP: 1, VALUE: 2 } } }),
      201,
    );
    const repos = await getRepositories();
    const row = await repos.interviews.findById(created.interview.id);
    const agents = await repos.agents.findByIds(row?.agentIds ?? []);
    const bySegment = Object.groupBy(agents, (agent) => agent.segmentId ?? "none");
    for (const [segment, list] of Object.entries(bySegment)) {
      expect((list ?? []).length).toBeLessThanOrEqual({ COMP: 1, VALUE: 2 }[segment] ?? 0);
    }
    expect(row?.panel?.selection.kind).toBe("agents");
  });

  it("answers dryRun with the estimate only and creates nothing", async () => {
    const repos = await getRepositories();
    const before = (await repos.interviews.listByRunGroup(fixture.runGroupId)).length;
    const result = dataOf<Record<string, unknown>>(await create({ dryRun: true }));
    expect(Object.keys(result)).toEqual(["estimate"]);
    expect(result["estimate"]).toMatchObject({
      calls: expect.any(Number),
      usd: expect.any(Number),
    });
    expect((await repos.interviews.listByRunGroup(fixture.runGroupId)).length).toBe(before);
  });

  it("enforces question and agent caps (422), needs questions (400) and a started replica (409), and replays requestIds", async () => {
    holdJobs();
    const many = Array.from({ length: 21 }, (_, index) => ({ ...SCALE, id: `q${index}` }));
    expect(errorOf(await create({ questions: many }), 422, "LIMIT_EXCEEDED").details).toMatchObject(
      { limit: "MAX_PANEL_QUESTIONS" },
    );
    expect(
      errorOf(await create({ selection: { mode: "random", k: 301 } }), 422, "LIMIT_EXCEEDED")
        .details,
    ).toMatchObject({ limit: "MAX_PANEL_AGENTS" });
    errorOf(await create({ questions: [] }), 400, "VALIDATION");
    const queued = dataOf<{ runGroup: { id: string } }>(
      await call(createRunGroupRoute, "/api/run-groups", {
        json: { worldId: fixture.worldId, ...TINY_RUN },
      }),
      201,
    ).runGroup.id;
    expect(errorOf(await create({ runGroupId: queued }), 409, "CONFLICT").details).toMatchObject({
      reason: "run_not_started",
    });
    const requestId = "0192f1c4-0000-7000-8000-00000000f00d";
    const first = dataOf<Created>(await create({ requestId }), 201);
    expect(dataOf(await create({ requestId, title: "Other" }))).toMatchObject({
      replayed: true,
      interview: { id: first.interview.id },
    });
  });

  it("runs to completion through the inline driver and exports its responses as CSV", async () => {
    const created = dataOf<Created>(await create({ questions: [SCALE, PSM] }), 201);
    await drainJobs();
    const interview = await view(created.interview.id, "answers");
    expect(interview.status).toBe("completed");
    expect(interview.answers?.length).toBeGreaterThanOrEqual(20);
    const answers = interview.answers?.length ?? 0;
    const reports = await (await getRepositories()).reports.listByRunGroup(fixture.runGroupId);
    const reportId = reports.find((report) => report.status === "ready")?.id ?? "";
    const csv = await call(exportRoute, "", {
      params: { id: reportId },
      query: { format: "csv", table: `panel-responses:${created.interview.id}` },
    });
    expect(csv.text.split("\r\n").filter(Boolean)).toHaveLength(answers + 1);
    expect(
      (
        await call(exportRoute, "", {
          params: { id: reportId },
          query: { format: "csv", table: `panel-summary:${created.interview.id}` },
        })
      ).text,
    ).toContain("likely,overall,");
    errorOf(
      await call(exportRoute, "", {
        params: { id: reportId },
        query: { format: "csv", table: "panel-summary:not-an-id" },
      }),
      404,
      "NOT_FOUND",
    );
  });

  it("lets a price_sensitivity report start once a PSM panel has completed", async () => {
    const { POST: createReport } = await import("@/app/api/reports/route");
    holdJobs();
    const res = await call(createReport, "/api/reports", {
      json: { runGroupIds: [fixture.runGroupId], template: "price_sensitivity" },
    });
    expect(res.status, res.text).toBe(201);
  });
});

describe("POST /api/interviews/:id/retry (R29)", () => {
  it("retries only failed panels, moving them to queued before sending the numbered event", async () => {
    const enqueue = holdJobs();
    const { interview } = dataOf<Created>(await create({}), 201);
    expect(
      errorOf(
        await call(retry, "", { params: { id: interview.id }, method: "POST" }),
        409,
        "CONFLICT",
      ).details,
    ).toMatchObject({ reason: "not_retryable" });
    await (await getRepositories()).interviews.update(interview.id, { status: "failed" });
    expect(
      dataOf<{ interview: InterviewSummaryDto }>(
        await call(retry, "", { params: { id: interview.id }, method: "POST" }),
        202,
      ).interview.status,
    ).toBe("queued");
    expect(enqueue).toHaveBeenLastCalledWith({
      name: "interview/panel.requested",
      id: `panel:${interview.id}:2`,
      data: { interviewId: interview.id },
    });
  });
});
