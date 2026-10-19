import { describe, expect, it } from "vitest";

import {
  divergingStack,
  interpolateAt,
  mergeSeriesRows,
  sortRows,
  sparklinePath,
  sparklinePoints,
  toBandPoint,
} from "./transforms";

describe("toBandPoint (FR-REP-06: no band when n < 2)", () => {
  it("keeps the 10–90% band for two or more replicas", () => {
    expect(toBandPoint(540, { median: 0.34, p10: 0.308, p90: 0.396, n: 3 })).toEqual({
      x: 540,
      median: 0.34,
      band: [0.308, 0.396],
      n: 3,
    });
  });

  it("drops the band for a single replica", () => {
    expect(toBandPoint(540, { median: 0.34, p10: null, p90: null, n: 1 }).band).toBeNull();
  });
});

describe("mergeSeriesRows", () => {
  it("builds one Recharts row per x with median, band and replica columns", () => {
    const rows = mergeSeriesRows([
      {
        id: "club",
        points: [
          toBandPoint(900, { median: 0.5, p10: 0.4, p90: 0.6, n: 3 }),
          toBandPoint(540, { median: 0.2, p10: 0.1, p90: 0.3, n: 3 }),
        ],
        replicas: [[{ x: 540, y: 0.25 }]],
      },
      { id: "rec", points: [toBandPoint(540, { median: 0.1, p10: null, p90: null, n: 1 })] },
    ]);

    expect(rows).toEqual([
      { x: 540, club: 0.2, club__band: [0.1, 0.3], club__r0: 0.25, rec: 0.1, rec__band: null },
      { x: 900, club: 0.5, club__band: [0.4, 0.6] },
    ]);
  });
});

describe("divergingStack (UI §5.5: the neutral bin straddles zero)", () => {
  it("lays five bins out around zero", () => {
    const segments = divergingStack([0.1, 0.2, 0.4, 0.2, 0.1]);

    expect(segments.map((s) => [s.start, s.end])).toEqual([
      [-0.5, -0.4],
      [-0.4, -0.2],
      [-0.2, 0.2],
      [0.2, 0.4],
      [0.4, 0.5],
    ]);
  });
});

describe("helpers", () => {
  it("interpolates linearly and clamps at the ends", () => {
    const line = [
      { x: 100, y: 1 },
      { x: 300, y: 0 },
    ];
    expect(interpolateAt(line, 200)).toBeCloseTo(0.5);
    expect(interpolateAt(line, 50)).toBe(1);
    expect(interpolateAt([], 50)).toBeNull();
  });

  it("sorts table rows by number or text", () => {
    const rows = [
      { name: "b", n: 2 },
      { name: "a", n: 10 },
    ];
    expect(sortRows(rows, "n", "descending").map((r) => r.name)).toEqual(["a", "b"]);
    expect(sortRows(rows, "name", "ascending").map((r) => r.name)).toEqual(["a", "b"]);
  });

  it("orders text with numbers naturally and keeps missing values last in both directions", () => {
    const rows: Readonly<Record<string, string | number>>[] = [
      { day: "Day 10", raw: 0.3 },
      { day: "Day 2", raw: 0.1 },
      { day: "—" },
      { day: "Day 1", raw: 0.2 },
    ];

    expect(sortRows(rows, "day", "ascending").map((r) => r.day)).toEqual([
      "Day 1",
      "Day 2",
      "Day 10",
      "—",
    ]);
    expect(sortRows(rows, "raw", "ascending").map((r) => r.day)).toEqual([
      "Day 2",
      "Day 1",
      "Day 10",
      "—",
    ]);
    expect(sortRows(rows, "raw", "descending").map((r) => r.day)).toEqual([
      "Day 10",
      "Day 1",
      "Day 2",
      "—",
    ]);
  });

  it("draws a sparkline that breaks on missing values", () => {
    expect(sparklinePath(sparklinePoints([0, 1], 10, 10, 0))).toBe("M0,10L10,0");
    expect(sparklinePath(sparklinePoints([0, null, 1], 10, 10, 0))).toBe("M0,10M10,0");
  });
});
