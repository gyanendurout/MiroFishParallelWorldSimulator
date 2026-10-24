import { describe, expect, it } from "vitest";

import type { LiftRow } from "./chart-data";
import { comparisonRows, primaryRanking, variantLetters } from "./comparison-model";

const row = (metric: string, variant: string, median: number, classification: LiftRow["classification"] = "clear_gain"): LiftRow => ({
  metric, variant, kind: "ratio", median, p10: median - 0.05, p90: median + 0.05, n: 3, classification, paired: true,
});

describe("comparison table model (UI §11.4)", () => {
  const lifts = [row("negShare", "B", -0.2), row("negShare", "C", 0.1, "clear_loss"), row("intentMean", "B", -0.13, "clear_loss"), row("intentMean", "C", 0.02, "no_clear_difference")];

  it("orders metrics by the label table and lists variants", () => {
    expect(comparisonRows(lifts).map((entry) => entry.label)).toEqual(["Intent", "Negative share"]);
    expect(variantLetters(lifts)).toEqual(["B", "C"]);
  });

  it("marks better, worse and no-difference cells with the metric's polarity", () => {
    const [intent, negative] = comparisonRows(lifts);

    expect(intent?.cells.get("B")?.better).toBe(false);
    expect(intent?.cells.get("C")?.better).toBeNull();
    expect(negative?.cells.get("B")?.better).toBe(true);
    expect(negative?.cells.get("C")?.better).toBe(false);
  });

  it("underlines the best clearly-better variant only", () => {
    const [intent, negative] = comparisonRows(lifts);

    expect(negative?.cells.get("B")?.best).toBe(true);
    expect([...(intent?.cells.values() ?? [])].some((cell) => cell.best)).toBe(false);
  });

  it("writes the ranking line for the primary metric", () => {
    expect(primaryRanking(lifts, "intentMean", "A")).toBe("A > C > B on intent");
    expect(primaryRanking(lifts, "awarenessRate", "A")).toBeNull();
  });
});
