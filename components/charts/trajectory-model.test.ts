import { describe, expect, it } from "vitest";

import {
  endLabelMargin,
  endLabelSpecs,
  endLabelText,
  labelledSeries,
  trajectoryTable,
  zeroLabelSide,
  type TrajectorySeries,
} from "./trajectory-model";
import { estimateTextWidth, toBandPoint } from "./transforms";

const line = (label: string, medians: readonly (number | null)[]): TrajectorySeries => ({
  id: label,
  label,
  color: "var(--foreground)",
  points: medians.map((median, index) =>
    toBandPoint(index, { median, p10: null, p90: null, n: 1 }),
  ),
});

describe("end labels (UI §7.3 direct labels at line ends)", () => {
  it("writes the series name and its last value", () => {
    expect(endLabelText("Club players", 0.58, "share")).toBe("Club players 58%");
  });

  it("places one label per series at its last known point, names included", () => {
    const series = [line("Club players", [0.1, 0.58, null]), line("Coaches", [null, null])];

    expect(endLabelSpecs(series, "share")).toEqual([
      { key: "Club players", text: "Club players 58%", x: 1, value: 0.58 },
    ]);
  });

  it("reserves room for the longest end label so none is clipped", () => {
    const series = [line("All", [0.1, 0.2]), line("Mean sentiment", [0.1, 0.13])];

    expect(endLabelMargin(series, "score")).toBeGreaterThanOrEqual(
      estimateTextWidth("Mean sentiment +0.13", 12),
    );
  });
});

describe("labelledSeries (UI §3.3 relief rule)", () => {
  const coloured = (slot: number): TrajectorySeries => ({
    ...line(`S${slot}`, [0.1]),
    color: `var(--viz-cat-${slot})`,
  });

  it("labels every series up to four", () => {
    const series = [1, 2, 3, 4].map(coloured);

    expect(labelledSeries(series)).toEqual(series);
  });

  it("still labels sub-3:1 slots when there are too many series for all labels", () => {
    const series = [1, 2, 3, 4, 5, 6].map(coloured);

    expect(labelledSeries(series).map((s) => s.label)).toEqual(["S4", "S6"]);
  });
});

describe("zeroLabelSide (the Neutral baseline label stays clear of the line)", () => {
  it("sits below zero when the data starts at or above it", () => {
    expect(zeroLabelSide([line("Mean sentiment", [null, 0.04, 0.1])])).toBe("below");
  });

  it("sits above zero when the data starts below it", () => {
    expect(zeroLabelSide([line("Mean sentiment", [-0.2, 0.1])])).toBe("above");
  });
});

describe("trajectoryTable (table twin of a trajectory)", () => {
  it("has one row per x with median and band columns per series", () => {
    const table = trajectoryTable({
      caption: "Awareness by round",
      unit: "share",
      labelX: (x) => (x === 540 ? "Day 1 · morning" : "Day 1 · afternoon"),
      series: [
        {
          id: "all",
          label: "All agents",
          color: "var(--foreground)",
          points: [
            toBandPoint(540, { median: 0.08, p10: 0.06, p90: 0.1, n: 3 }),
            toBandPoint(900, { median: 0.12, p10: null, p90: null, n: 1 }),
          ],
        },
      ],
    });

    expect(table.columns).toEqual([
      { key: "x", label: "Time", sortKey: "x__sort" },
      { key: "all", label: "All agents", numeric: true, sortKey: "all__sort" },
      { key: "all__band", label: "All agents 10–90%", sortKey: "all__band__sort" },
    ]);
    // Display strings for the table and CSV, raw values (never shown) for sorting.
    expect(table.rows).toEqual([
      {
        x: "Day 1 · morning",
        x__sort: 540,
        all: "8.0%",
        all__sort: 0.08,
        all__band: "6.0–10%",
        all__band__sort: 0.06,
      },
      { x: "Day 1 · afternoon", x__sort: 900, all: "12%", all__sort: 0.12, all__band: "—" },
    ]);
  });
});
