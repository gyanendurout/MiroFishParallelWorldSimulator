import { describe, expect, it } from "vitest";

import type { ChartSourcesDto } from "./chart-sources";
import { resolveChart, toChartSources, type ChartSources } from "./chart-data";

const point = (round: number, median: number | null, p10: number | null = null, p90: number | null = null) => ({ round, simDay: Math.ceil(round / 2), median, p10, p90, n: 3 });
const spec = (type: string, keys: readonly string[], xKind = "round") => ({ type, series: keys.map((key) => ({ key, label: key, band: true })), x: { kind: xKind }, y: { unit: "share" as const } });
const SOURCES: ChartSources = {
  series: {
    "A:intentMean": { metric: "intentMean", letter: "A", points: [point(1, 0.2, 0.18, 0.22), point(2, 0.27, 0.23, 0.31)] },
    "A:intentMean:COMP": { metric: "intentMean", letter: "A", segmentId: "COMP", points: [point(1, 0.3), point(2, 0.41, 0.36, 0.47), point(3, null)] },
  },
  lifts: [{ metric: "intentMean", variant: "B", kind: "ratio", median: -0.13, p10: -0.22, p90: -0.04, n: 3, classification: "clear_loss", paired: true }],
  hist: { "hist:A:sentiment": [{ id: "r1", label: "R01", hist: [0.1, 0.2, 0.4, 0.2, 0.1], n: 80 }] },
  sov: { "sov:A": { subject: "Kestrel", shares: { Kestrel: 0.4, Other: 0.6 } } },
  psm: { "psm:q-psm": { n: 80, curves: [], pmc: 189, opp: 205, ipp: 219, pme: 249 } },
  gg: { "gg:q-gg": { n: 80, ladder: [199, 219], demand: [0.6, 0.4], revenueMaxPrice: 199 } },
};

describe("resolveChart (PD-31: EN §17.9 specs → render data from the R23 payload, never guessed)", () => {
  it("draws trajectories from series", () => {
    expect(resolveChart(spec("trajectory", ["A:intentMean"]), SOURCES)).toMatchObject({ kind: "trajectory", xKind: "round", lines: [{ id: "A:intentMean", points: [{ round: 1 }, { round: 2 }] }] });
  });

  it("reads segment bars from the last settled point", () => {
    expect(resolveChart(spec("segment_bars", ["A:intentMean:COMP"], "segment"), SOURCES)).toMatchObject({ kind: "levels", rows: [{ median: 0.41, p10: 0.36, p90: 0.47 }] });
  });

  it("reads lifts, distributions and share of voice from their tables", () => {
    expect(resolveChart(spec("lift", ["lift:intentMean"], "variant"), SOURCES)).toMatchObject({ kind: "lift", rows: [{ variant: "B" }] });
    expect(resolveChart(spec("distribution", ["hist:A:sentiment"], "bin"), SOURCES)).toMatchObject({ kind: "distribution", rows: [{ id: "r1" }] });
    expect(resolveChart(spec("share_of_voice", ["sov:A"], "variant"), SOURCES)).toMatchObject({ kind: "sov", sov: { subject: "Kestrel" } });
  });

  it("reads price charts from the panel tables", () => {
    expect(resolveChart(spec("psm", ["psm:q-psm"], "price"), SOURCES)).toMatchObject({ kind: "psm", psm: { ipp: 219 } });
    expect(resolveChart(spec("demand", ["gg:q-gg"], "price"), SOURCES)).toMatchObject({ kind: "demand", gg: { revenueMaxPrice: 199 } });
  });

  it("declares everything else unavailable", () => {
    expect(resolveChart(spec("trajectory", ["B:intentMean"]), SOURCES).kind).toBe("unavailable");
    expect(resolveChart(spec("distribution", ["hist:B:sentiment"], "bin"), SOURCES).kind).toBe("unavailable");
    expect(resolveChart(spec("share_of_voice", ["sov:B"], "variant"), SOURCES).kind).toBe("unavailable");
    expect(resolveChart(spec("demand", ["gg:none"], "price"), SOURCES).kind).toBe("unavailable");
    expect(resolveChart(spec("lift", ["lift:awarenessRate"], "variant"), SOURCES).kind).toBe("unavailable");
    expect(resolveChart(spec("trajectory", ["A:intentMean"], "price"), SOURCES).kind).toBe("unavailable");
    expect(resolveChart(spec("heatmap", ["A:intentMean"]), SOURCES).kind).toBe("unavailable");
  });
});

describe("toChartSources (R23 series payload at the boundary)", () => {
  it("drops lift rows that have no median, keeps the rest unchanged", () => {
    const dto = {
      ...SOURCES,
      lifts: [
        { metric: "intentMean", variant: "B", kind: "ratio", median: null, p10: null, p90: null, n: 0, classification: "no_clear_difference", paired: true },
        { metric: "intentMean", variant: "C", kind: "ratio", median: 0.1, p10: 0, p90: 0.2, n: 3, classification: "clear_gain", paired: true },
      ],
    } as unknown as ChartSourcesDto;

    const sources = toChartSources(dto);

    expect(sources.lifts.map((lift) => lift.variant)).toEqual(["C"]);
    expect(sources.series).toBe(dto.series);
  });
});
