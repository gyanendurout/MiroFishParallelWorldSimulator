import { describe, expect, it } from "vitest";

import { mergeDefined, withoutUndefined } from "./objects";

describe("withoutUndefined / mergeDefined (T1.7 review ruling)", () => {
  it("drops keys whose value is undefined and keeps null, 0 and false", () => {
    expect(withoutUndefined({ a: undefined, b: null, c: 0, d: false })).toEqual({
      b: null,
      c: 0,
      d: false,
    });
    expect(Object.keys(withoutUndefined({ a: undefined }))).toEqual([]);
  });

  it("merges a patch over a base without letting undefined erase stored values", () => {
    const base = Object.freeze({ populationSize: 80, defaultPreset: "standard" });
    const merged = mergeDefined(base, { populationSize: undefined, defaultPreset: "quick" });
    expect(merged).toEqual({ populationSize: 80, defaultPreset: "quick" });
    expect(base).toEqual({ populationSize: 80, defaultPreset: "standard" });
  });

  it("treats a missing patch as no change", () => {
    expect(mergeDefined({ a: 1 }, undefined)).toEqual({ a: 1 });
  });
});
