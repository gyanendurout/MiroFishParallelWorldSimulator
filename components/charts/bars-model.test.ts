import { describe, expect, it } from "vitest";

import { describeDistribution, toShareOfVoiceBars } from "./bars-model";

describe("toShareOfVoiceBars (UI §5.5: subject = signal, competitors = viz-other, Unbranded last and faint)", () => {
  it("orders by share with Unbranded last and marks the subject", () => {
    const bars = toShareOfVoiceBars(
      { unbranded: 0.11, rival: 0.24, subject: 0.38 },
      { subject: "Paddle X", rival: "Rival Co", unbranded: "Unbranded" },
      "subject",
    );

    expect(bars.map((bar) => [bar.label, bar.tone])).toEqual([
      ["Paddle X", "focus"],
      ["Rival Co", "context"],
      ["Unbranded", "faint"],
    ]);
  });
});

describe("describeDistribution", () => {
  it("summarises negative and positive shares per row", () => {
    const text = describeDistribution([
      { id: "club", label: "Club players", hist: [0.05, 0.13, 0.3, 0.32, 0.2], n: 20 },
    ]);

    expect(text).toBe("Club players: 18% negative, 52% positive.");
  });

  it("says when it summarises only the first rows", () => {
    const rows = [1, 2, 3, 4, 5, 6].map((n) => ({
      id: `s${n}`,
      label: `Segment ${n}`,
      hist: [0.2, 0.2, 0.2, 0.2, 0.2],
      n: 10,
    }));

    const text = describeDistribution(rows);

    expect(text).toMatch(/^First 4 of 6 groups\. Segment 1: 40% negative, 40% positive;/);
    expect(text).not.toContain("Segment 5");
  });
});
