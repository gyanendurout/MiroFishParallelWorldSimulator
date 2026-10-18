import { describe, expect, it } from "vitest";

import { chunkDocuments, chunkText } from "./chunk";

/** `count` six-character words with no sentence or paragraph breaks. */
const words = (count: number) => "alpha ".repeat(count);

describe("chunkText (ENGINE.md section 2.1)", () => {
  it("30,000 chars → 3 chunks with 800-char overlap", () => {
    const text = words(5_000);

    const chunks = chunkText(text);

    expect(text).toHaveLength(30_000);
    expect(chunks).toHaveLength(3);
    expect(chunks.every((c) => c.text.length <= 12_000)).toBe(true);
    expect(chunks.at(-1)?.end).toBe(30_000);
    for (const [prev, next] of chunks.slice(1).map((c, i) => [chunks[i], c] as const)) {
      const overlap = (prev?.end ?? 0) - next.start;
      expect(overlap).toBeGreaterThan(800 - 6);
      expect(overlap).toBeLessThanOrEqual(800);
      expect(text[next.start - 1]).toBe(" ");
    }
  });

  it("prefers paragraph, then sentence boundaries", () => {
    const sentence = "The Apex costs $249 at launch. ";
    const paragraphFirst = `${"word ".repeat(1_400)}\n\n${sentence.repeat(400)}`;
    const sentencesOnly = sentence.repeat(800);

    const [byParagraph] = chunkText(paragraphFirst);
    const [bySentence] = chunkText(sentencesOnly);

    expect(byParagraph?.end).toBe(7_002);
    expect(byParagraph?.text.endsWith("\n\n")).toBe(true);
    expect(bySentence?.text.endsWith("launch. ")).toBe(true);
    expect(bySentence?.text.length).toBeGreaterThan(11_900);
  });

  it("cuts hard inside a word only when a window has no whitespace", () => {
    const chunks = chunkText("x".repeat(13_000));

    expect(chunks.map((c) => [c.start, c.end])).toEqual([
      [0, 12_000],
      [11_200, 13_000],
    ]);
  });

  it("uses CHUNK_TOKENS and CHUNK_OVERLAP_TOKENS from the options", () => {
    const chunks = chunkText(words(2_000), { chunkTokens: 1_000, overlapTokens: 0 });

    expect(chunks.map((c) => c.text.length)).toEqual([3_996, 3_996, 3_996, 12]);
  });

  it("chunks each seed document separately and returns nothing for empty text", () => {
    const chunks = chunkDocuments([
      { id: "seed-a", text: words(10) },
      { id: "seed-b", text: "" },
      { id: "seed-c", text: "Short." },
    ]);

    expect(chunks.map((c) => [c.seedDocumentId, c.index])).toEqual([
      ["seed-a", 0],
      ["seed-c", 0],
    ]);
  });
});
