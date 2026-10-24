import { describe, expect, it } from "vitest";

import { spreadWithin } from "./label-layout";

describe("spreadWithin (UI §7.3: end labels never overprint)", () => {
  it("leaves labels that already clear each other where they are", () => {
    expect(
      spreadWithin(
        [
          { key: "a", y: 10 },
          { key: "b", y: 40 },
        ],
        14,
        0,
        100,
      ),
    ).toEqual({ a: 10, b: 40 });
  });

  it("pushes crowded labels apart in the order of their anchors", () => {
    expect(
      spreadWithin(
        [
          { key: "lower", y: 52 },
          { key: "upper", y: 50 },
        ],
        14,
        0,
        100,
      ),
    ).toEqual({ upper: 50, lower: 64 });
  });

  it("slides a stack up when it would overrun the bottom", () => {
    expect(
      spreadWithin(
        [
          { key: "a", y: 95 },
          { key: "b", y: 96 },
          { key: "c", y: 97 },
        ],
        14,
        0,
        100,
      ),
    ).toEqual({ a: 72, b: 86, c: 100 });
  });

  it("keeps a label below the top bound", () => {
    expect(spreadWithin([{ key: "a", y: -5 }], 14, 0, 100)).toEqual({ a: 0 });
  });
});
