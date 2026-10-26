import { describe, expect, it } from "vitest";

import { segmentRefs } from "./dto";

describe("segmentRefs (colour slots)", () => {
  it("numbers segments by descending share, ties in spec order, capped at slot 8", () => {
    const segments = Array.from({ length: 10 }, (_, index) => ({
      id: `S${index}`,
      name: `Segment ${index}`,
      share: index === 3 ? 0.4 : 0.05,
    }));
    const refs = segmentRefs(segments);
    expect(refs.find((ref) => ref.id === "S3")?.colorSlot).toBe(1);
    expect(refs.find((ref) => ref.id === "S0")?.colorSlot).toBe(2);
    expect(refs.find((ref) => ref.id === "S1")?.colorSlot).toBe(3);
    expect(refs.find((ref) => ref.id === "S9")?.colorSlot).toBe(8);
    expect(refs).toHaveLength(10);
  });
});
