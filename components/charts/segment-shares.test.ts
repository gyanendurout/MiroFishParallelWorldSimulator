import { describe, expect, it } from "vitest";

import { boundaryValueText, moveBoundary, pixelsToPercent } from "./segment-shares";

describe("moveBoundary (UI §5.3 editable SegmentBar: total locked at 100%, minimum 3%)", () => {
  it("moves share across a boundary", () => {
    expect(moveBoundary([34, 28, 14, 24], 0, 5)).toEqual([39, 23, 14, 24]);
  });

  it("stops at the 3% minimum on either side", () => {
    expect(moveBoundary([34, 28, 14, 24], 0, 30)).toEqual([59, 3, 14, 24]);
    expect(moveBoundary([34, 28, 14, 24], 2, -20)).toEqual([34, 28, 3, 35]);
  });

  it("ignores a boundary that does not exist", () => {
    expect(moveBoundary([50, 50], 3, 5)).toEqual([50, 50]);
  });

  it("never changes the total", () => {
    const moved = moveBoundary([12, 30, 8, 50], 1, -17);

    expect(moved.reduce((sum, share) => sum + share, 0)).toBe(100);
  });
});

describe("helpers", () => {
  it("converts a drag distance to whole percent of the bar", () => {
    expect(pixelsToPercent(40, 400)).toBe(10);
    expect(pixelsToPercent(3, 0)).toBe(0);
  });

  it("names both sides of a boundary for screen readers", () => {
    expect(
      boundaryValueText({ name: "Club players", share: 34 }, { name: "Recreational", share: 28 }),
    ).toBe("Club players 34%, Recreational 28%");
  });
});
