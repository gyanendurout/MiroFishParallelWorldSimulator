// lib/engine/metrics/gini.test.ts
import { describe, expect, it } from "vitest";

import { gini } from "./gini";

describe("gini (ENGINE §13.1)", () => {
  it("is 0 for equal values, fewer than two values or a zero mean", () => {
    expect([gini([3, 3, 3]), gini([5]), gini([]), gini([0, 0])]).toEqual([0, 0, 0, 0]);
  });

  it("matches the closed form for one holder of everything", () => {
    // n = 4, one value 4: Σ|xi−xj| = 2·3·4 = 24; 2·n²·x̄ = 2·16·1 = 32 → 0.75 = (n−1)/n.
    expect(gini([0, 0, 0, 4])).toBeCloseTo(0.75, 12);
  });
});
