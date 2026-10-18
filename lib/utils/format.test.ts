import { describe, expect, it } from "vitest";

import { formatSimLabel } from "./format";

describe("formatSimLabel (ENGINE.md section 6.1)", () => {
  it.each([
    [540, "Day 1 · 09:00"],
    [2 * 1440 + 9 * 60 + 40, "Day 3 · 09:40"],
    [1439, "Day 1 · 23:59"],
    [-60, "Day 0 · 23:00"],
    [-1, "Day 0 · 23:59"],
  ])("labels minute %i as %s", (minute, label) => {
    expect(formatSimLabel(minute)).toBe(label);
  });
});
