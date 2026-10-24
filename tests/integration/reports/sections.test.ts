// tests/integration/reports/sections.test.ts
import { afterAll, beforeAll, describe, expect, it } from "vitest";

import type { EngineContext } from "@/lib/engine/context";
import { evidencePackStep } from "@/lib/engine/report/evidence";
import { sectionStep } from "@/lib/engine/report/sections";
import { insertQueuedReport, newReportRow } from "@/lib/engine/report/template";
import { InternalError, UpstreamAiError } from "@/lib/utils/errors";

import { reportGroup } from "../helpers/canonical";
import { createTestEngine, type TestEngine } from "../helpers/test-context";

describe("section steps (mock; ENGINE §17.3, FR-RPT-13)", () => {
  let t: TestEngine;
  let reportId = "";
  beforeAll(async () => {
    t = await createTestEngine();
    const { group, scenario } = await reportGroup(t.ctx, { replicas: 1 });
    reportId = (await t.ctx.repos.transaction((tx) => insertQueuedReport(tx, newReportRow({ scenario, group, template: "launch_pricing_memo", isMock: true })))).id;
    await evidencePackStep(t.ctx, { reportId, rebuild: true });
  });
  afterAll(async () => t.close());

  const failing = (error: Error): EngineContext => ({ ...t.ctx, ai: { provider: "mock", structured: () => Promise.reject(error) } });
  const section = async (id: string) => (await t.ctx.repos.reports.findById(reportId))?.sections.find((s) => s.id === id);

  it("writes a section with quotes, charts and progress, and a retry overwrites it with the next attempt number", async () => {
    const first = await sectionStep(t.ctx, { reportId, sectionId: "timeline" });
    expect(first.summary.status).toBe("ok");
    expect(first.progress).toMatchObject({ phase: "sections", total: 11 });
    const written = await section("timeline");
    expect([written?.status, written?.attempts, written?.charts.length]).toEqual(["ok", 1, 1]);
    expect(written?.bodyMd).toMatch(/\[\[P\d+\]\]/);
    expect(first.events.map((e) => e.code)).toEqual(["report.section_written"]);
    await sectionStep(t.ctx, { reportId, sectionId: "timeline" });
    const again = await section("timeline");
    expect({ ...again, attempts: 1 }).toEqual(written);
    expect(again?.attempts).toBe(2);
  });

  it("marks the section failed on an upstream AI error and keeps the report going", async () => {
    const out = await sectionStep(failing(new UpstreamAiError("down", { provider: "mock", reason: "provider_unavailable" })), { reportId, sectionId: "risks" });
    expect([out.summary.status, out.events.map((e) => e.code)]).toEqual(["failed", ["report.section_failed"]]);
    expect(await section("risks")).toMatchObject({ status: "failed", attempts: 1, error: { code: "UPSTREAM_AI" } });
    expect((await t.ctx.repos.reports.findById(reportId))?.status).toBe("generating");
  });

  it("rethrows other errors and refuses a section that is not a writer step", async () => {
    await expect(sectionStep(failing(new InternalError("boom")), { reportId, sectionId: "segments" })).rejects.toBeInstanceOf(InternalError);
    expect((await section("segments"))?.status).toBe("writing");
    await expect(sectionStep(t.ctx, { reportId, sectionId: "methodology" })).rejects.toMatchObject({ code: "NOT_FOUND" });
  });
});
