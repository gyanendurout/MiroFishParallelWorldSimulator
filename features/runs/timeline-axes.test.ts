import { describe, expect, it } from "vitest";

import { awarenessTitle, labelForX, roundEndingAt, xDomainOf } from "./timeline-axes";
import { toTimeline } from "./view-models";

const TIMELINE = toTimeline([
  { round: 1, startMinute: 540, hours: 6 },
  { round: 2, startMinute: 900, hours: 6 },
]);

describe("timeline axes", () => {
  it("finds the round ending at x and labels it", () => {
    expect(roundEndingAt(900, TIMELINE)?.round).toBe(1);
    expect(labelForX(900, TIMELINE)).toContain("R01");
    expect(labelForX(700, TIMELINE)).toBe("Day 1 · 11:40");
  });

  it("spans the first start to the last end", () => {
    expect(xDomainOf(TIMELINE)).toEqual([540, 1260]);
  });

  it("names the fastest-rising segment", () => {
    const row = (round: number, median: number) => ({ round, metrics: { awarenessRate: { median, p10: null, p90: null, n: 3 } } });
    const aggregate = { byRound: [], bySegment: { a: [row(1, 0.1), row(2, 0.2)], b: [row(1, 0.1), row(2, 0.5)] } };

    expect(awarenessTitle(aggregate, [{ id: "a", name: "Club", colorSlot: 1 }, { id: "b", name: "Value Seekers", colorSlot: 2 }])).toBe("Awareness rose fastest among value seekers");
    expect(awarenessTitle(null, [])).toBe("Awareness by segment");
  });
});
