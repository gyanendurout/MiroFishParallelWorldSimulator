import { beforeAll, describe, expect, it } from "vitest";

import { POST as retry } from "@/app/api/reports/[id]/retry/route";
import { GET } from "@/app/api/reports/[id]/route";
import { POST } from "@/app/api/reports/route";
import { POST as createRunGroupRoute } from "@/app/api/run-groups/route";
import type { ReportViewDto } from "@/features/reports/queries";
import { getRepositories } from "@/lib/db/repositories";
import type { ReportSummaryDto } from "@/lib/engine/schemas/dto";

import { holdJobs, setupApiDatabase } from "../helpers/api-db";
import { TINY_RUN, finishedRunGroup } from "../helpers/fixtures";
import { call, dataOf, errorOf } from "../helpers/route";

setupApiDatabase("all");
let fixture: Awaited<ReturnType<typeof finishedRunGroup>>;
beforeAll(async () => {
  fixture = await finishedRunGroup();
});
const create = (json: Record<string, unknown>) => call(POST, "/api/reports", { json });
const retryReport = (id: string, json: unknown = {}) => call(retry, "", { params: { id }, json });

describe("POST /api/reports (R22)", () => {
  it("queues a report with every template section pending and emits report:<id>:1", async () => {
    const enqueue = holdJobs();
    const { report } = dataOf<{ report: ReportSummaryDto }>(
      await create({ runGroupIds: [fixture.runGroupId] }),
      201,
    );
    expect(report).toMatchObject({
      template: "launch_pricing_memo",
      status: "queued",
      runGroupIds: [fixture.runGroupId],
    });
    expect(enqueue).toHaveBeenCalledWith({
      name: "report/generate.requested",
      id: `report:${report.id}:1`,
      data: { reportId: report.id },
    });
    const sections = (await (await getRepositories()).reports.findById(report.id))?.sections ?? [];
    expect([sections.length, sections.every((section) => section.status === "pending")]).toEqual([
      12,
      true,
    ]);
  });

  it("refuses unavailable templates, missing panels, unfinished, duplicate, mixed and too many groups", async () => {
    holdJobs();
    const reason = async (json: Record<string, unknown>, status: number, code: string) =>
      errorOf(await create(json), status, code).details as { reason?: string; limit?: string };
    await expect(
      reason(
        { runGroupIds: [fixture.runGroupId], template: "calibration_review" },
        400,
        "VALIDATION",
      ),
    ).resolves.toMatchObject({ reason: "template_not_available" });
    await expect(
      reason({ runGroupIds: [fixture.runGroupId], template: "price_sensitivity" }, 409, "CONFLICT"),
    ).resolves.toMatchObject({ reason: "panel_required" });
    const queued = dataOf<{ runGroup: { id: string } }>(
      await call(createRunGroupRoute, "/api/run-groups", {
        json: { worldId: fixture.worldId, ...TINY_RUN },
      }),
      201,
    ).runGroup.id;
    await expect(reason({ runGroupIds: [queued] }, 409, "CONFLICT")).resolves.toMatchObject({
      reason: "group_not_finished",
    });
    await expect(
      reason({ runGroupIds: [fixture.runGroupId, fixture.runGroupId] }, 400, "VALIDATION"),
    ).resolves.toMatchObject({ reason: "duplicate_run_group" });
    const five = Array.from(
      { length: 5 },
      (_, index) => `0192f1c4-0000-7000-8000-00000000000${index}`,
    );
    await expect(reason({ runGroupIds: five }, 422, "LIMIT_EXCEEDED")).resolves.toMatchObject({
      limit: "MAX_REPORT_GROUPS",
    });
  });

  it("replays a requestId", async () => {
    holdJobs();
    const requestId = "0192f1c4-0000-7000-8000-00000000abcd";
    const first = dataOf<{ report: ReportSummaryDto }>(
      await create({ runGroupIds: [fixture.runGroupId], requestId }),
      201,
    );
    expect(dataOf(await create({ runGroupIds: [fixture.runGroupId], requestId }))).toMatchObject({
      replayed: true,
      report: { id: first.report.id },
    });
  });
});

describe("GET /api/reports/:id (R23)", () => {
  it("serves every chart table, cited posts and segment colours, hides the pack, and answers 304", async () => {
    const reports = await (await getRepositories()).reports.listByRunGroup(fixture.runGroupId);
    const reportId = reports.find((report) => report.status === "ready")?.id ?? "";
    const res = await call(GET, "", { params: { id: reportId } });
    const view = dataOf<ReportViewDto>(res);
    expect(view.report).toMatchObject({
      status: "ready",
      isMock: true,
      runGroupIds: [fixture.runGroupId],
    });
    const keys = view.report.sections.flatMap((section) =>
      section.charts.flatMap((chart) => chart.series.map((series) => series.key)),
    );
    const known = new Set([
      ...Object.keys(view.series.series),
      ...Object.keys(view.series.hist),
      ...Object.keys(view.series.sov),
      ...Object.keys(view.series.psm),
      ...Object.keys(view.series.gg),
      ...view.series.lifts.map((lift) => `lift:${lift.metric}`),
    ]);
    // Every series key a chart names is served (psm/gg appear only when a price panel ran).
    const missing = keys.filter((key) => !known.has(key) && !/^(psm|gg|seg):/.test(key));
    expect(missing).toEqual([]);
    expect(Object.keys(view.series.series).length).toBeGreaterThan(0);
    expect(Object.keys(view.series.hist).length).toBeGreaterThan(0);
    expect(view.series.hist["hist:A:sentiment"]?.[0]?.hist).toHaveLength(5);
    expect(Object.values(view.series.sov)[0]?.subject).toEqual(expect.any(String));
    const cited = view.report.sections.flatMap((section) => section.evidence.map((e) => e.postId));
    expect(view.citedPosts.map((post) => post.id).toSorted()).toEqual(
      [...new Set(cited)].toSorted(),
    );
    for (const post of view.citedPosts) {
      expect(post).toMatchObject({ runId: fixture.runId, replicaIndex: 0 });
    }
    expect(view.segments.length).toBeGreaterThanOrEqual(4);
    expect(res.text).not.toContain("evidencePack");
    expect(
      (
        await call(GET, "", {
          params: { id: reportId },
          headers: { "if-none-match": res.headers.get("etag") ?? "" },
        })
      ).status,
    ).toBe(304);
  });

  it("serves a queued report with empty tables", async () => {
    holdJobs();
    const { report } = dataOf<{ report: ReportSummaryDto }>(
      await create({ runGroupIds: [fixture.runGroupId] }),
      201,
    );
    const view = dataOf<ReportViewDto>(await call(GET, "", { params: { id: report.id } }));
    expect(view.series.lifts).toEqual([]);
    expect(view.citedPosts).toEqual([]);
  });
});

describe("R22 usable replica", () => {
  it("rejects a completed_partial group whose replicas all failed", async () => {
    const repos = await getRepositories();
    const { runGroupId, runId } = await finishedRunGroup();
    await repos.runs.update(runId, { status: "failed" });
    await repos.runGroups.update(runGroupId, { status: "completed_partial" });
    const res = await create({ runGroupIds: [runGroupId] });
    expect(errorOf(res, 409, "CONFLICT").details).toMatchObject({ reason: "no_usable_replica" });
  });
});

describe("POST /api/reports/:id/retry (R25)", () => {
  it("answers nothing_to_retry for a partial report without failed sections", async () => {
    holdJobs();
    const repos = await getRepositories();
    const { report } = dataOf<{ report: ReportSummaryDto }>(
      await create({ runGroupIds: [fixture.runGroupId] }),
      201,
    );
    const sections = (await repos.reports.findById(report.id))?.sections ?? [];
    for (const section of sections) {
      await repos.reports.upsertSection(report.id, { ...section, status: "ok" });
    }
    await repos.reports.update(report.id, { status: "partial" });
    expect(errorOf(await retryReport(report.id), 409, "CONFLICT").details).toMatchObject({
      reason: "nothing_to_retry",
    });
  });

  it("retries failed sections of a partial report, then a whole failed report, with numbered event ids", async () => {
    const enqueue = holdJobs();
    const repos = await getRepositories();
    const { report } = dataOf<{ report: ReportSummaryDto }>(
      await create({ runGroupIds: [fixture.runGroupId] }),
      201,
    );
    expect(errorOf(await retryReport(report.id), 409, "CONFLICT").details).toMatchObject({
      reason: "not_retryable",
    });
    const sections = (await repos.reports.findById(report.id))?.sections ?? [];
    for (const [index, section] of sections.entries()) {
      await repos.reports.upsertSection(report.id, {
        ...section,
        status: index === 3 ? "failed" : "ok",
      });
    }
    await repos.reports.update(report.id, { status: "partial" });
    expect(
      errorOf(await retryReport(report.id, { sectionIds: ["nope"] }), 400, "VALIDATION").details,
    ).toMatchObject({ reason: "unknown_section" });
    expect(
      dataOf<{ report: ReportSummaryDto }>(await retryReport(report.id), 202).report.status,
    ).toBe("generating");
    expect(enqueue).toHaveBeenLastCalledWith({
      name: "report/generate.requested",
      id: `report:${report.id}:2`,
      data: { reportId: report.id, sectionIds: [sections[3]?.id] },
    });
    expect((await repos.reports.findById(report.id))?.sections[3]?.status).toBe("pending");
    await repos.reports.update(report.id, { status: "failed" });
    dataOf(await retryReport(report.id), 202);
    expect(enqueue).toHaveBeenLastCalledWith({
      name: "report/generate.requested",
      id: `report:${report.id}:3`,
      data: { reportId: report.id },
    });
    expect((await repos.reports.findById(report.id))?.status).toBe("queued");
  });
});
