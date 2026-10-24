import { describe, expect, it } from "vitest";

import { liftDomain, liftText, rankingLine } from "./lift-model";

const lift = (variant: string, median: number, p10: number | null, p90: number | null, classification: "clear_gain" | "clear_loss" | "no_clear_difference", kind: "ratio" | "delta" = "ratio") =>
  ({ metric: "intentMean", variant, kind, median, p10, p90, classification });

describe("lift cells (UI §11.4 comparison mode)", () => {
  it("writes ratios as signed percent with a bracketed band", () => {
    expect(liftText(lift("B", -0.13, -0.22, -0.04, "clear_loss"))).toBe("−13% [−22, −4]");
  });

  it("writes deltas as signed scores", () => {
    expect(liftText(lift("B", -0.09, -0.15, -0.02, "clear_loss", "delta"))).toBe("−0.09 [−0.15, −0.02]");
  });

  it("reads a band that includes 0 as no clear difference", () => {
    expect(liftText(lift("C", 0.02, -0.05, 0.08, "no_clear_difference"))).toBe("≈ no clear difference");
  });

  it("says when there is no band", () => {
    expect(liftText(lift("B", 0.2, null, null, "clear_gain"))).toBe("+20% (no band)");
  });
});

describe("ranking and domain", () => {
  it("ranks variants with the baseline at zero", () => {
    expect(rankingLine("intent", "A", [lift("B", -0.13, -0.22, -0.04, "clear_loss"), lift("C", -0.39, -0.47, -0.3, "clear_loss")])).toBe("A > B > C on intent");
  });

  it("says when no variant is distinguishable", () => {
    expect(rankingLine("intent", "A", [lift("B", 0.01, -0.04, 0.05, "no_clear_difference")])).toBe("No variant is distinguishable on intent.");
  });

  it("uses a symmetric domain on a round step", () => {
    expect(liftDomain([lift("B", -0.13, -0.22, -0.04, "clear_loss"), lift("C", -0.39, -0.47, -0.3, "clear_loss")])).toEqual([-0.5, 0.5]);
  });
});
