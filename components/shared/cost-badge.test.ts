import { describe, expect, it } from "vitest";

import { costLevel, spokenUsd } from "./cost-badge";

describe("costLevel (UI §5.8: < 80% ink, 80–99% warning, ≥ 100% destructive)", () => {
  it.each([
    [0.5, undefined, "ok"],
    [7.9, 10, "ok"],
    [8, 10, "warning"],
    [10, 10, "reached"],
  ] as const)("$%f of cap %s is %s", (amount, cap, level) => {
    expect(costLevel(amount, cap)).toBe(level);
  });

  it("spells amounts out for screen readers", () => {
    expect(spokenUsd(2.14)).toBe("2.14 US dollars");
  });
});
