import { describe, expect, it } from "vitest";

import { createRng, cyrb128, streamKey, xoshiro128ss } from "./rng";

describe("cyrb128 + xoshiro128** reproduce the published vectors (ENGINE.md section 1.1)", () => {
  it("seeds pws:42:agent:0", () => {
    const state = cyrb128("pws:42:agent:0");
    const next = xoshiro128ss(state);

    expect([...state]).toEqual([0xf6df8b8f, 0x916150e4, 0xbeace7e7, 0x1cd6b19f]);
    expect([next(), next(), next()]).toEqual([228330947, 441601806, 3645270925]);
  });

  it("seeds pws:42:graph", () => {
    const next = xoshiro128ss(cyrb128("pws:42:graph"));

    expect([next(), next(), next()]).toEqual([1949079246, 4014737549, 563334279]);
  });

  it("maps uint32 to floats in [0, 1)", () => {
    const rng = createRng("pws:42:agent:0");

    expect(rng.next()).toBeCloseTo(0.0531624414, 10);
  });
});

describe("Rng helpers", () => {
  it("gives identical sequences for identical keys and different ones otherwise", () => {
    const draw = (key: string) => Array.from({ length: 5 }, createRng(key).next);
    const a = createRng("pws:1:x");
    const b = createRng("pws:1:x");

    expect([a.next(), a.next()]).toEqual([b.next(), b.next()]);
    expect(draw("pws:1:x")).not.toEqual(draw("pws:1:y"));
  });

  it("normal() has mean 0 and sd 1 within 0.02 over 20k draws", () => {
    const rng = createRng("pws:7:normal");
    const xs = Array.from({ length: 20_000 }, () => rng.normal(0, 1));
    const mean = xs.reduce((s, x) => s + x, 0) / xs.length;
    const sd = Math.sqrt(xs.reduce((s, x) => s + (x - mean) ** 2, 0) / xs.length);

    expect(Math.abs(mean)).toBeLessThan(0.02);
    expect(Math.abs(sd - 1)).toBeLessThan(0.02);
  });

  it("int() stays inside the inclusive range", () => {
    const rng = createRng("pws:7:int");
    const values = new Set(Array.from({ length: 2_000 }, () => rng.int(1, 3)));

    expect([...values].toSorted()).toEqual([1, 2, 3]);
  });

  it("sampleWeighted never picks weight 0 and shuffle keeps every item", () => {
    const rng = createRng("pws:7:sample");

    for (let i = 0; i < 200; i += 1) {
      expect(rng.sampleWeighted(["a", "b", "c"], [1, 0, 2], 2)).not.toContain("b");
    }
    expect(rng.shuffle([1, 2, 3, 4]).toSorted()).toEqual([1, 2, 3, 4]);
  });

  it("builds stream keys", () => {
    expect(streamKey(42, "round", 3, "agent", 7, "time")).toBe("pws:42:round:3:agent:7:time");
  });
});
