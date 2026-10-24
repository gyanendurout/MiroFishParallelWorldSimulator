import { describe, expect, it } from "vitest";

import {
  dayTicks,
  formatBandRange,
  niceTicks,
  thinTicksToFit,
  tickLabel,
  valueDomain,
  valueTicks,
} from "./axis";

describe("value ticks (UI §7.3: clean ticks, compact from 1,000)", () => {
  it("uses fixed ticks for shares and scores", () => {
    expect(valueTicks("share")).toEqual([0, 0.25, 0.5, 0.75, 1]);
    expect(valueTicks("score")).toEqual([-1, 0, 1]);
  });

  it("finds nice steps", () => {
    expect(niceTicks(0, 37)).toEqual([0, 10, 20, 30, 40]);
    expect(niceTicks(149, 299)).toEqual([100, 150, 200, 250, 300]);
  });

  it("keeps counts and indexes on whole-number ticks, even on an empty chart", () => {
    expect(valueTicks("count", valueDomain("count"))).toEqual([0, 1]);
    expect(valueTicks("count", valueDomain("count", [0, 3]))).toEqual([0, 1, 2, 3]);
    expect(valueTicks("index", valueDomain("index", [0, 9]))).toEqual([0, 5, 10]);
    expect(valueTicks("usd", valueDomain("usd", [0, 3]))).toEqual([0, 1, 2, 3]);
  });

  it.each([
    ["share", 0.25, "25%"],
    ["score", -1, "−1"],
    ["score", 1, "+1"],
    ["count", 1500, "1.5K"],
    ["usd", 199, "$199"],
  ] as const)("labels a %s tick %f as %s", (unit, value, label) => {
    expect(tickLabel(unit, value)).toBe(label);
  });

  it("formats bands per unit", () => {
    expect(formatBandRange("share", 0.36, 0.47)).toBe("36–47%");
    expect(formatBandRange("score", 0.09, 0.24)).toBe("+0.09–0.24");
  });
});

describe("dayTicks (UI §11.2: x = simulated time, ticks at day starts)", () => {
  const launchWeekEnd = 540 + 192 * 60;

  it("puts one tick per day, the first at the schedule start", () => {
    const ticks = dayTicks(540, launchWeekEnd);

    expect(ticks).toHaveLength(9);
    expect(ticks[0]).toEqual({ value: 540, label: "Day 1" });
    expect(ticks[1]).toEqual({ value: 1440, label: "Day 2" });
  });

  it("thins ticks for narrow screens", () => {
    expect(dayTicks(540, launchWeekEnd, 6).map((tick) => tick.label)).toEqual([
      "Day 1",
      "Day 3",
      "Day 5",
      "Day 7",
      "Day 9",
    ]);
  });
});

describe("thinTicksToFit (labels never overlap in a narrow plot)", () => {
  const ticks = dayTicks(540, 540 + 192 * 60);
  const domain = [540, 540 + 192 * 60] as const;

  it("keeps every tick when the plot is wide enough", () => {
    expect(thinTicksToFit(ticks, domain, 1200, 64)).toHaveLength(9);
  });

  it("drops ticks closer than the minimum gap and always keeps the first", () => {
    const labels = thinTicksToFit(ticks, domain, 400, 64).map((tick) => tick.label);

    expect(labels[0]).toBe("Day 1");
    expect(labels).toEqual(["Day 1", "Day 3", "Day 5", "Day 7", "Day 9"]);
  });

  it("leaves ticks alone before the plot is measured", () => {
    expect(thinTicksToFit(ticks, domain, 0, 64)).toHaveLength(9);
  });
});
