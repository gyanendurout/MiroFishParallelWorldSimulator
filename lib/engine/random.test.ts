// lib/engine/random.test.ts
import { describe, expect, it } from "vitest";

import * as utils from "@/lib/utils/rng";

import { createRng, cyrb128, streamKey } from "./random";

describe("lib/engine/random is lib/utils/rng (PD-21)", () => {
  it("re-exports the Phase 1 generator, so engine and mock streams are one implementation", () => {
    expect([createRng, cyrb128, streamKey]).toEqual([
      utils.createRng,
      utils.cyrb128,
      utils.streamKey,
    ]);
    expect(cyrb128("pws:42:agent:0")).toEqual([0xf6df8b8f, 0x916150e4, 0xbeace7e7, 0x1cd6b19f]);
  });

  it("streams with different keys are independent", () => {
    const draw = (key: string): number[] => {
      const rng = createRng(key);
      return [rng.next(), rng.next(), rng.next()];
    };
    expect(draw(streamKey(42, "agent", 0))).toEqual(draw("pws:42:agent:0"));
    expect(draw(streamKey(42, "agent", 1))).not.toEqual(draw(streamKey(42, "agent", 0)));
  });
});
