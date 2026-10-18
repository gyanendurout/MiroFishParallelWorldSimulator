import { describe, expect, it } from "vitest";

import { WorldVarsSchema } from "./common";
import {
  clamp,
  cleanMarkdown,
  cleanText,
  codePointLength,
  containsTerm,
  countWords,
  cutToSentence,
  padToCodePoints,
  parseWorldVars,
  slugify,
  snakeCase,
  textList,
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

describe("text scrubbing", () => {
  it("removes C0 and C1 control characters and repairs lone surrogates", () => {
    expect(cleanText("a\u0000b\u0007c\u0085d")).toBe("abcd");
    expect(cleanText("x\uD800y")).toBe("x\uFFFDy");
  });

  it("keeps tabs and newlines in Markdown while dropping other control characters", () => {
    expect(cleanMarkdown("a\tb\r\n\u0000c\uDC00")).toBe("a\tb\nc\uFFFD");
  });

  it("treats zero-width-only text as empty", () => {
    expect(cleanText("\u200B\u200C\u200D\u2060\uFEFF")).toBe("");
    expect(cleanText("Ka\u200Bt\uFEFFe")).toBe("Kate");
    expect(countWords("\u200B \u200B")).toBe(0);
    expect(textList(["\u200B", "real"], 5, 20)).toEqual(["real"]);
  });

  it("strips invisible characters before NFC, so cleaning twice changes nothing", () => {
    // Arrange: an invisible character between "e" and a combining acute accent.
    const inputs = ["e\u200B\u0301", "e\u0007\u0301", "Cafe\u2060\u0301 \uFEFF\u0301"];

    // Act
    const once = inputs.map((input) => cleanText(input));

    // Assert
    expect(once).toEqual(["\u00E9", "\u00E9", "Caf\u00E9 \u0301"]);
    expect(once.map((text) => cleanText(text))).toEqual(once);
    expect(cleanMarkdown(cleanMarkdown("e\u200B\u0301"))).toBe(cleanMarkdown("e\u200B\u0301"));
  });

  it("measures and pads in code points", () => {
    expect(codePointLength("\u{1F600}a")).toBe(2);
    expect(padToCodePoints("\u{1F600}", 2, ".")).toBe("\u{1F600}.");
    expect(padToCodePoints("ab", 2, ".")).toBe("ab");
  });
});

describe("accent folding and world variable values", () => {
  it("transliterates the letters NFKD keeps whole", () => {
    expect(slugify("Stra\u00dfe \u00c6sir \u0152uvre")).toBe("strasse-aesir-oeuvre");
    expect(slugify("\u00d8re \u0141\u00f3d\u017a \u0110ak")).toBe("ore-lodz-dak");
  });

  it("reads currency amounts, thousands separators and booleans in any case", () => {
    const vars = parseWorldVars([
      { key: "price", value: "$249" },
      { key: "msrp", value: "1,299.50" },
      { key: "discount", value: "-\u20ac5" },
      { key: "flag", value: "TRUE" },
      { key: "other", value: "False" },
      { key: "label", value: "12,34" },
      { key: "huge", value: "9".repeat(400) },
    ]);

    expect(vars).toEqual({
      price: 249,
      msrp: 1299.5,
      discount: -5,
      flag: true,
      other: false,
      label: "12,34",
      huge: "9".repeat(80),
    });
    expect(WorldVarsSchema.safeParse(vars).success).toBe(true);
  });
});
