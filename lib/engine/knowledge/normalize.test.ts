// lib/engine/knowledge/normalize.test.ts
import { describe, expect, it } from "vitest";

import { isTokenSubset, matchForm, normalizeName, trigramSimilarity } from "./normalize";

describe("normalizeName (ENGINE §2.3 step 1)", () => {
  it.each([
    ["Acme Paddles", "acme paddles"],
    ["ACME paddles,", "acme paddles"],
    ["The Kestrel Paddle Co.", "kestrel paddle"],
    ["Kestrel Paddle Company", "kestrel paddle"],
    ["Smith & Sons, Inc.", "smith and sons"],
    ["Café Pickle", "cafe pickle"],
    ["the", "the"],
  ])("%s → %s", (input, expected) => {
    expect(normalizeName(input)).toBe(expected);
  });
});

describe("trigram similarity (pg_trgm padding)", () => {
  it("scores identical, near and unrelated names", () => {
    expect(trigramSimilarity("acme paddles", "acme paddles")).toBe(1);
    expect(trigramSimilarity("kestrel paddles", "kestrel paddle")).toBeCloseTo(0.823529, 6);
    expect(
      trigramSimilarity(
        "kestrel apex foam pickleball paddle",
        "kestrel apex foam pickleball paddles",
      ),
    ).toBeCloseTo(0.921053, 6);
    expect(trigramSimilarity("joola", "selkirk")).toBe(0);
  });

  it("detects token subsets and builds the fact match form", () => {
    expect(isTokenSubset("kestrel", "kestrel paddles")).toBe(true);
    expect(isTokenSubset("acme paddles", "acme paddles")).toBe(false);
    expect(matchForm("  Kestrel   SELLS paddles. ")).toBe("kestrel sells paddles.");
  });
});
