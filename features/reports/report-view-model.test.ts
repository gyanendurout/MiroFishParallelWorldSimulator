import { describe, expect, it } from "vitest";

import type { ReportDto } from "./contract-stub";
import { dekOf, figureStarts, isFinished, isWritten, segmentSlotsOf } from "./report-view-model";
import type { ChartSources } from "./chart-data";
import { reportOutline } from "./report-model";

const section = (id: string, charts: number, status = "ok", bodyMd = "") => ({ id, title: id, status, charts: Array.from({ length: charts }, (_, i) => ({ id: `c${i}` })), bodyMd, evidence: [] });
const report = (sections: ReturnType<typeof section>[], extra: Partial<ReportDto> = {}) => ({ template: "launch_pricing_memo", bottomLine: null, sections, ...extra }) as unknown as ReportDto;

describe("report view model", () => {
  it("numbers figures across sections, at most two per section, after the comparison plot", () => {
    const r = report([section("verdict", 0), section("predictions", 3), section("risks", 1)]);
    const outline = reportOutline(r.template, r.sections as never);

    expect([...figureStarts(r, outline, false)]).toEqual([["verdict", 1], ["predictions", 1], ["risks", 3]]);
    expect(figureStarts(r, outline, true).get("predictions")).toBe(2);
  });

  it("assigns segment colour slots by first appearance", () => {
    const point = { round: 1, simDay: 1, median: 1, p10: null, p90: null, n: 1 };
    const sources = { series: { a: { metric: "m", letter: "A", segmentId: "club", points: [point] }, b: { metric: "m", letter: "A", points: [point] }, c: { metric: "m", letter: "A", segmentId: "rec", points: [point] } } } as unknown as ChartSources;

    expect([...segmentSlotsOf(sources)]).toEqual([["club", 1], ["rec", 2]]);
  });

  it("takes the dek from the bottom line, else the verdict's first sentence", () => {
    expect(dekOf(report([], { bottomLine: { text: "Hold the price.", confidence: 0.6 } }))).toBe("Hold the price.");
    expect(dekOf(report([section("verdict", 0, "ok", "Launch with conditions [[P1]]. Second sentence.")]))).toBe("Launch with conditions.");
    expect(dekOf(report([]))).toBeNull();
  });

  it("knows written and finished statuses", () => {
    expect([isWritten("ready"), isWritten("partial"), isWritten("generating")]).toEqual([true, true, false]);
    expect([isFinished("failed"), isFinished("queued")]).toEqual([true, false]);
  });
});
