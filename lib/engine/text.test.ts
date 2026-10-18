// lib/engine/text.test.ts
import { describe, expect, it } from "vitest";

import {
  estimateTokens,
  mentionsAny,
  normalizeForMatch,
  slugify,
  truncateAtWord,
  truncateWords,
} from "./text";

describe("text helpers", () => {
  it("re-exports the schema layer's slug and cut helpers", () => {
    expect(slugify("Gear Talk!")).toBe("gear-talk");
    expect(slugify("x".repeat(50))).toHaveLength(32);
    expect(truncateAtWord("word ".repeat(80) + "end", 280).length).toBe(279);
    expect(truncateWords("a b c d", 2)).toBe("a b");
  });

  it("estimates tokens as ceil(chars / 4)", () => {
    expect(estimateTokens("abcde")).toBe(2);
  });

  it("matches names on word boundaries, case-insensitively", () => {
    expect(mentionsAny("Loving the APEX foam so far", ["Apex Foam"])).toBe(true);
    expect(mentionsAny("apexfoam is a typo", ["Apex Foam"])).toBe(false);
    expect(normalizeForMatch("  “Grit”  wore\n off ")).toBe('"grit" wore off');
  });
});
