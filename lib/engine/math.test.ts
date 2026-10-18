// lib/engine/math.test.ts
import { describe, expect, it } from "vitest";

import { clamp, mean, populationSd, quantile, round9, shareOf } from "./math";

describe("math helpers", () => {
  it("computes type-7 quantiles (0.30, 0.34, 0.41 → 0.34, 0.308, 0.396)", () => {
    expect(quantile([0.41, 0.3, 0.34], 0.5)).toBeCloseTo(0.34, 12);
    expect(quantile([0.41, 0.3, 0.34], 0.1)).toBeCloseTo(0.308, 12);
    expect(quantile([0.41, 0.3, 0.34], 0.9)).toBeCloseTo(0.396, 12);
    expect(quantile([], 0.5)).toBeNull();
  });

  it("returns population statistics and shares", () => {
    expect(mean([1, 2, 3])).toBe(2);
    expect(populationSd([1, 3])).toBe(1);
    expect(mean([])).toBeNull();
    expect(shareOf([1, 2, 3, 4], (x) => x > 2)).toBe(0.5);
    expect(shareOf([], () => true)).toBe(0);
  });

  it("clamps and rounds to 9 significant digits", () => {
    expect(clamp(5, 0, 1)).toBe(1);
    expect(round9(0.1 + 0.2)).toBe(0.3);
    expect(round9(123456.7891234)).toBe(123456.789);
  });
});
