import { describe, expect, it } from "vitest";

import { WorldVarsSchema } from "./common";
import {
  clamp,
  containsTerm,
  cutToSentence,
  parseWorldVars,
  slugify,
  snakeCase,
  truncateAtWord,
  truncateWords,
} from "./normalize";

describe("normalisation helpers", () => {
  it("clamps into range and maps non-finite values to the minimum", () => {
    expect([clamp(2, -1, 1), clamp(-3, -1, 1), clamp(0.2, -1, 1), clamp(Number.NaN, 0, 1)]).toEqual(
      [1, -1, 0.2, 0],
    );
  });

  it("cuts at the last space inside the final 20 characters, else hard", () => {
    const words = `${"word ".repeat(80)}`.trim();
    const noSpaces = "x".repeat(400);

    expect(truncateAtWord(words, 280)).toHaveLength(279);
    expect(truncateAtWord(words, 280).endsWith("word")).toBe(true);
    expect(truncateAtWord(noSpaces, 280)).toHaveLength(280);
  });

  it("counts code points, not UTF-16 units", () => {
    expect(Array.from(truncateAtWord("\u{1F600}".repeat(300), 280))).toHaveLength(280);
  });

  it("truncates by words and ends on a sentence when it can", () => {
    expect(truncateWords("one two three four", 2)).toBe("one two");
    expect(cutToSentence("First sentence here. Second one is longer than allowed", 6)).toBe(
      "First sentence here.",
    );
  });

  it("builds slugs and snake_case identifiers", () => {
    expect(slugify("  Gear Talk & Reviews! ")).toBe("gear-talk-reviews");
    expect(slugify("Cr\u00e8me Br\u00fbl\u00e9e")).toBe("creme-brulee");
    expect(snakeCase("Competes With")).toBe("competes_with");
    expect(snakeCase("42 things")).toBe("");
  });

  it("matches subject terms on word boundaries only", () => {
    expect(containsTerm("I tried the Kestrel Apex today", ["kestrel apex"])).toBe(true);
    expect(containsTerm("kestrelapex is a typo", ["kestrel apex", "Kestrel"])).toBe(false);
  });

  it("parses wire world variables into typed values", () => {
    const vars = parseWorldVars([
      { key: "Price", value: "219" },
      { key: "price", value: "999" },
      { key: "free_shipping", value: "true" },
      { key: "message", value: "Built to last" },
      { key: "1bad", value: "x" },
    ]);

    expect(vars).toEqual({ price: 219, free_shipping: true, message: "Built to last" });
    expect(WorldVarsSchema.safeParse(vars).success).toBe(true);
  });

  it("keeps at most 12 world variables", () => {
    const many = Array.from({ length: 15 }, (_, i) => ({ key: `v${i}`, value: String(i) }));

    expect(Object.keys(parseWorldVars(many))).toHaveLength(12);
    expect(WorldVarsSchema.safeParse(Object.fromEntries(many.map((m) => [m.key, 1]))).success).toBe(
      false,
    );
  });
});
