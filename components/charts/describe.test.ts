import { describe, expect, it } from "vitest";

import { describeTrajectory } from "./describe";

const labelX = (x: number): string => `Day ${x}`;

describe("describeTrajectory (UI §7.4 one-sentence summary)", () => {
  it("states a rise for one series", () => {
    const text = describeTrajectory({
      metric: "Awareness",
      unit: "share",
      labelX,
      series: [
        {
          label: "All agents",
          points: [
            { x: 1, y: 0.08 },
            { x: 7, y: 0.41 },
          ],
        },
      ],
    });

    expect(text).toBe("Awareness rose from 8.0% on Day 1 to 41% on Day 7.");
  });

  it("says when a score held steady", () => {
    const text = describeTrajectory({
      metric: "Mean sentiment",
      unit: "score",
      labelX,
      series: [
        {
          label: "All",
          points: [
            { x: 1, y: 0.12 },
            { x: 2, y: 0.13 },
          ],
        },
      ],
    });

    expect(text).toBe("Mean sentiment held steady at +0.13 from Day 1 to Day 2.");
  });

  it("names the leader and the laggard for several series", () => {
    const text = describeTrajectory({
      metric: "Awareness",
      unit: "share",
      labelX,
      series: [
        { label: "Recreational", points: [{ x: 7, y: 0.37 }] },
        { label: "Club players", points: [{ x: 7, y: 0.58 }] },
      ],
    });

    expect(text).toBe(
      "Awareness on Day 7: Club players led at 58%; Recreational was lowest at 37%.",
    );
  });

  it("reports missing data", () => {
    expect(describeTrajectory({ metric: "Intent", unit: "share", labelX, series: [] })).toBe(
      "Intent: no data yet.",
    );
  });
});
