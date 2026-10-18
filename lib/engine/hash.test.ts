// lib/engine/hash.test.ts
import { describe, expect, it } from "vitest";

import { canonicalJson, sha256Hex } from "./hash";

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
});
