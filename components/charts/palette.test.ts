import { describe, expect, it } from "vitest";

import { needsDirectLabel, segmentColor, singleSeriesColor } from "./palette";

describe("palette (UI §7.2, §10.2)", () => {
  it("maps a stored colour slot to its press ink variable", () => {
    expect(segmentColor(3)).toBe("var(--viz-cat-3)");
  });

  it("clamps slots to 1–8 (a 9th series is never a generated hue)", () => {
    expect(segmentColor(0)).toBe("var(--viz-cat-1)");
    expect(segmentColor(12)).toBe("var(--viz-cat-8)");
  });

  it("uses ink on paper and world-glow in the observatory for a single series", () => {
    expect(singleSeriesColor("paper")).toBe("var(--foreground)");
    expect(singleSeriesColor("observatory")).toBe("var(--world-glow)");
  });

  it("flags the sub-3:1 light-mode slots (saffron 4, persimmon 6) as needing a direct label", () => {
    expect([1, 2, 3, 4, 5, 6, 7, 8].filter((slot) => needsDirectLabel(segmentColor(slot)))).toEqual(
      [4, 6],
    );
    expect(needsDirectLabel("var(--foreground)")).toBe(false);
  });
});
