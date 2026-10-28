import { beforeAll, describe, expect, it } from "vitest";

import { GET as exportRoute } from "@/app/api/reports/[id]/export/route";
import { POST as createReportRoute } from "@/app/api/reports/route";
import { getRepositories } from "@/lib/db/repositories";

import { holdJobs, setupApiDatabase } from "../helpers/api-db";
import { finishedRunGroup } from "../helpers/fixtures";
import { call, dataOf, errorOf } from "../helpers/route";

setupApiDatabase("all");
let reportId = "";
let runGroupId = "";
beforeAll(async () => {
  ({ runGroupId } = await finishedRunGroup());
  const reports = await (await getRepositories()).reports.listByRunGroup(runGroupId);
  reportId = reports.find((report) => report.status === "ready")?.id ?? "";
});
const download = (id: string, query: Record<string, string>) =>
  call(exportRoute, "", { params: { id }, query });

describe("GET /api/reports/:id/export (R24)", () => {
  it("downloads Markdown with the mandatory labels and caches it", async () => {
    const res = await download(reportId, { format: "md" });
    expect([res.status, res.headers.get("content-type")]).toEqual([
      200,
      "text/markdown; charset=utf-8",
    ]);
    expect(res.headers.get("content-disposition")).toMatch(
      new RegExp(
        `^attachment; filename="how-will-the-pickleball[a-z0-9-]*-${reportId.slice(0, 8)}\\.md"$`,
      ),
    );
    expect(res.text).toContain(
      "synthetic evidence: directional, best for comparing options, not for absolute market sizing",
    );
    expect(res.text).toContain("Mock mode");
    expect((await (await getRepositories()).reports.findById(reportId))?.markdown).toBe(res.text);
    expect((await download(reportId, { format: "md" })).text).toBe(res.text);
  });

  it("exports every CSV table with a header row (the BOM is stripped by Response.text())", async () => {
    const predictions = await download(reportId, { format: "csv", table: "predictions" });
    expect(predictions.headers.get("content-type")).toBe("text/csv; charset=utf-8");
    expect(predictions.text.startsWith("metric,label,variant,median,p10,p90,n,")).toBe(true);
    expect((await download(reportId, { format: "csv", table: "segments" })).text).toContain(
      "variant,segment_id,segment,metric",
    );
    for (const [table, header] of [
      ["lifts", "metric,variant,kind"],
      ["risks", "section,variant,title"],
      ["recommendations", "rank,text,expected_effect"],
    ] as const) {
      const res = await download(reportId, { format: "csv", table });
      expect(res.status).toBe(200);
      expect(res.text.startsWith(header)).toBe(true);
    }
  });

  it("rejects unknown tables and formats (400) and unfinished reports (409)", async () => {
    expect(
      errorOf(await download(reportId, { format: "csv", table: "salaries" }), 400, "VALIDATION")
        .details,
    ).toMatchObject({ reason: "unknown_table" });
    errorOf(await download(reportId, { format: "csv" }), 400, "VALIDATION");
    errorOf(await download(reportId, { format: "pdf" }), 400, "VALIDATION");
    holdJobs();
    const queued = dataOf<{ report: { id: string } }>(
      await call(createReportRoute, "/api/reports", { json: { runGroupIds: [runGroupId] } }),
      201,
    ).report.id;
    expect(
      errorOf(await download(queued, { format: "md" }), 409, "CONFLICT").details,
    ).toMatchObject({
      reason: "report_not_ready",
    });
  });
});
