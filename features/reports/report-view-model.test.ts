import { describe, expect, it } from "vitest";

import type { ReportDto } from "./page-data";
import { dekOf, figureStarts, isFinished, isWritten, segmentSlotsOf } from "./report-view-model";
import type { ChartSources } from "./chart-data";
import { reportOutline } from "./report-model";

const section = (id: string, charts: number, status = "ok", bodyMd = "") => ({ id, title: id, status, charts: Array.from({ length: charts }, (_, i) => ({ id: `c${i}` })), bodyMd, evidence: [] });
const report = (sections: ReturnType<typeof section>[], extra: Partial<ReportDto> = {}) => ({ template: "launch_pricing_memo", bottomLine: null, sections, ...extra }) as unknown as ReportDto;

const emptySources = { series: {} } as unknown as ChartSources;

describe("report view model", () => {
  it("numbers figures across sections, at most two per section, after the comparison plot", () => {
    const r = report([section("verdict", 0), section("predictions", 3), section("risks", 1)]);
    const outline = reportOutline(r.template, r.sections as never);

    expect([...figureStarts(r, outline, false)]).toEqual([["verdict", 1], ["predictions", 1], ["risks", 3]]);
    expect(figureStarts(r, outline, true).get("predictions")).toBe(2);
  });

  it("takes segment colour slots from the world, so they match the run pages", () => {
    const segments = [{ id: "rec", name: "Recreationals", colorSlot: 4 }, { id: "club", name: "Club", colorSlot: 2 }];

    expect([...segmentSlotsOf(segments, emptySources)]).toEqual([["rec", 4], ["club", 2]]);
  });

  it("gives a segment the world does not list the next free slot, by first appearance", () => {
    const point = { round: 1, simDay: 1, median: 1, p10: null, p90: null, n: 1 };
    const sources = { series: { a: { metric: "m", letter: "A", segmentId: "club", points: [point] }, b: { metric: "m", letter: "A", points: [point] }, c: { metric: "m", letter: "A", segmentId: "rec", points: [point] } } } as unknown as ChartSources;

    expect([...segmentSlotsOf([{ id: "club", name: "Club", colorSlot: 3 }], sources)]).toEqual([["club", 3], ["rec", 4]]);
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
