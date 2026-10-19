import { describe, expect, it } from "vitest";

import {
  endLabelMargin,
  endLabelText,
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
    expect(endLabelText("Club players", 0.58, "share", false)).toBe("Club players 58%");
  });

  it("keeps only the value in a narrow plot, where the legend names the series", () => {
    expect(endLabelText("Club players", 0.58, "share", true)).toBe("58%");
  });

  it("reserves room for the longest end label so none is clipped", () => {
    const series = [line("All", [0.1, 0.2]), line("Mean sentiment", [0.1, 0.13])];

    expect(endLabelMargin(series, "score", false)).toBeGreaterThanOrEqual(
      estimateTextWidth("Mean sentiment +0.13", 12),
    );
    expect(endLabelMargin(series, "score", true)).toBeLessThan(
      estimateTextWidth("Mean sentiment +0.13", 12),
    );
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

    expect(table.columns.map((column) => column.label)).toEqual([
      "Time",
      "All agents",
      "All agents 10–90%",
    ]);
    expect(table.rows).toEqual([
      { x: "Day 1 · morning", all: "8.0%", all__band: "6.0–10%" },
      { x: "Day 1 · afternoon", all: "12%", all__band: "—" },
    ]);
  });
});
