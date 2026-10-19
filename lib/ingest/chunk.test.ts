import { describe, expect, it } from "vitest";

import { timed } from "@/tests/fixtures/ingest/hostile";

import { chunkDocuments, chunkText, type TextChunk } from "./chunk";

/** `count` six-character words with no sentence or paragraph breaks. */
const words = (count: number) => "alpha ".repeat(count);

const MAX_CHARS = 12_000;
const OVERLAP = 800;

/** Chunks tile the text in order: each starts inside its predecessor and moves forward. */
function expectTiling(text: string, chunks: readonly TextChunk[]): void {
  expect(chunks[0]?.start).toBe(0);
  expect(chunks.at(-1)?.end).toBe(text.length);
  for (const [prev, next] of chunks.slice(1).map((c, i) => [chunks[i], c] as const)) {
    expect(next.start).toBeGreaterThan(prev?.start ?? 0);
    expect(next.start).toBeLessThan(prev?.end ?? 0);
  }
}

/** Every chunk but the last is at least half full, so each advances at least half a chunk less overlap. */
function expectHalfFull(text: string, chunks: readonly TextChunk[]): void {
  expect(chunks.slice(0, -1).every((c) => c.text.length >= MAX_CHARS / 2)).toBe(true);
  expect(chunks.length).toBeLessThanOrEqual(Math.ceil(text.length / (MAX_CHARS / 2 - OVERLAP)));
}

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

  it("ignores a paragraph break that would leave less than half a chunk (blank line every 12.5k chars)", () => {
    const paragraph = words(2_083).slice(0, 12_498);
    const text = Array.from({ length: 24 }, () => paragraph).join("\n\n");

    const chunks = chunkText(text);

    expectTiling(text, chunks);
    expectHalfFull(text, chunks);
  });

  it("keeps chunks at least half full for a transcript of short turns and long monologues", () => {
    const turn = `Host: Thanks, go on.\n\nGuest: ${"we tested the paddle ".repeat(650)}\n\n`;
    const text = turn.repeat(20);

    const chunks = chunkText(text);

    expectTiling(text, chunks);
    expectHalfFull(text, chunks);
  });

  it("falls back to a late sentence end when the only paragraph break comes early", () => {
    const text = `Intro.\n\n${"The Apex costs $249 at launch. ".repeat(500)}`;

    const [first] = chunkText(text);

    expect(first?.text.endsWith("launch. ")).toBe(true);
    expect(first?.text.length).toBeGreaterThan(11_900);
  });

  it.each([
    ["a line break every 20,000 characters", ("x".repeat(19_999) + "\n").repeat(15)],
    ["a blank line every 12,500 characters", ("x".repeat(12_498) + "\n\n").repeat(24)],
  ])("ignores whitespace in the first half of the window too (T1.9: %s)", async (_label, text) => {
    const { cpuMs, value: chunks = [] } = await timed(() => chunkText(text));

    expect(cpuMs).toBeLessThan(100);
    expectTiling(text, chunks);
    expectHalfFull(text, chunks);
    expect(chunks.length).toBeGreaterThanOrEqual(27);
    expect(chunks.length).toBeLessThanOrEqual(30);
  });

  it("never splits a surrogate pair, at a hard cut or at an overlap start", () => {
    const text = `a${"\u{1F3D3}".repeat(14_000)}`;

    const chunks = chunkText(text);

    expectTiling(text, chunks);
    expect(chunks.length).toBeGreaterThan(1);
    expect(chunks.every((c) => c.text.isWellFormed())).toBe(true);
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
