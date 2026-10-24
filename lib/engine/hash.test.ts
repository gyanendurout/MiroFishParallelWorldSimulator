// lib/engine/hash.test.ts
import { describe, expect, it } from "vitest";

import { InternalError } from "@/lib/utils/errors";

import { canonicalJson, sha256Hex } from "./hash";

class Point {
  constructor(readonly x: number) {}
}

describe("canonical hashing", () => {
  it("hashes with SHA-256 hex", () => {
    expect(sha256Hex("abc")).toBe(
      "ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad",
    );
  });

  it("sorts keys, drops undefined and rounds numbers to 9 significant digits", () => {
    expect(canonicalJson({ b: 1, a: { d: 0.1 + 0.2, c: [3, undefined, "x"] }, z: undefined })).toBe(
      '{"a":{"c":[3,null,"x"],"d":0.3},"b":1}',
    );
  });

  it("keeps integers exact and rounds only fractional numbers (G1 review)", () => {
    expect(canonicalJson({ seq: 1_234_567_890_123, n: -42, third: 1 / 3 })).toBe(
      '{"n":-42,"seq":1234567890123,"third":0.333333333}',
    );
  });

  it("accepts null-prototype records like plain objects", () => {
    const record = Object.assign(Object.create(null) as Record<string, number>, { b: 2, a: 1 });
    expect(canonicalJson([record])).toBe('[{"a":1,"b":2}]');
  });

  it.each([
    ["NaN", Number.NaN],
    ["Infinity", Number.POSITIVE_INFINITY],
    ["a Date", new Date(0)],
    ["a Map", new Map([["a", 1]])],
    ["a class instance", new Point(1)],
    ["a function", () => 1],
    ["a symbol", Symbol("s")],
    ["a bigint", BigInt(10)],
  ])("refuses %s anywhere in the value instead of encoding it lossily", (_label, bad) => {
    expect(() => canonicalJson({ ok: 1, nested: [{ bad }] })).toThrow(InternalError);
  });

  it("refuses an undefined root (JSON.stringify would return undefined)", () => {
    expect(() => canonicalJson(undefined)).toThrow(InternalError);
  });
});
