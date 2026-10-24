import { describe, expect, it } from "vitest";

import { normalizeQuote, printMarker, quoteMatches, topUpQuotes, validateCitations } from "./citations";

const posts = [{ ref: "P1", postId: "a", content: "The grit wore down after two weeks… and the edge guard cracked.", engagement: 5 }, { ref: "P2", postId: "b", content: "“Worth every dollar” — at $249 it beats my old paddle.", engagement: 9 }];
const narratives = [{ ref: "N1", title: "Grit wear worries", summary: "Players doubt the grit lasts a season." }];

describe("citations (ENGINE §17.6)", () => {
  it("normalises quotes and matches ellipsis fragments in order", () => {
    expect(normalizeQuote("  “Worth every dollar”!! ")).toBe('"worth every dollar"');
    expect(quoteMatches("grit wore down … edge guard cracked", posts[0]?.content ?? "")).toBe(true);
    expect(quoteMatches("edge guard cracked … grit wore down", posts[0]?.content ?? "")).toBe(false);
  });

  it("keeps valid quotes, drops altered text with its sentence and unknown refs with their quote", () => {
    const body = ['People like the value. "it beats my old paddle" [[P2]] Others disagree.', '> "the grit is perfect" [[P1]]', 'See also [[P9]] and [[N1]]. "Players doubt the grit" [[N1]]'].join("\n");
    const out = validateCitations(body, posts, narratives);
    expect(out.bodyMd).toBe(['People like the value. "it beats my old paddle" [[P2]] Others disagree.', 'See also  and [[N1]]. "Players doubt the grit" [[N1]]'].join("\n"));
    expect(out.kept).toBe(1);
    expect(out.dropped).toEqual([{ ref: "P1", reason: "text_mismatch" }, { ref: "P9", reason: "unknown_ref" }]);
    expect(out.quotedRefs).toEqual(["P2"]);
  });

  it("cannot be bypassed by malformed refs, detached quotes, quotes cut by sentence splitting or repeated quotes", () => {
    const malformed = validateCitations(['"fake praise" [[P 1x]]', 'Bare [[F1]] and [[p2]] and [[]] markers. Fine [[ P2 ]].'].join("\n"), posts, narratives);
    expect(malformed.bodyMd).toBe("Bare  and  and  markers. Fine [[P2]].");
    expect(malformed.dropped.map((d) => d.reason)).toEqual(["unknown_ref", "unknown_ref", "unknown_ref", "unknown_ref"]);
    expect(malformed.kept).toBe(0);
    const detached = validateCitations('As one said, "the paddle is flawless" — see [[P1]].', posts, narratives);
    expect([detached.bodyMd, detached.dropped]).toEqual(["", [{ ref: "P1", reason: "text_mismatch" }]]);
    const cut = validateCitations('"It broke. Totally useless" [[P1]]', posts, narratives);
    expect([cut.bodyMd, cut.kept]).toEqual(["", 0]);
    const repeated = validateCitations('"it beats my old paddle" [[P2]] and again "It beats my old paddle!" [[P2]].', posts, narratives);
    expect([repeated.kept, repeated.quotedRefs]).toEqual([1, ["P2"]]);
    expect(validateCitations("Multiple.   Spaces stay sane.", posts, narratives).bodyMd).toBe("Multiple. Spaces stay sane.");
  });

  it.each([
    ["punctuation between the quote and its marker", "“Totally fake words”. [[P1]]"],
    ["a quote wrapped across blockquote lines", '> "Totally fake words\n> more fake" [[P1]]'],
    ["a hard-wrapped paragraph", 'He said "Totally fake\nwords" [[P1]]'],
    ["a marker in its own paragraph", 'P1 said: "Totally fake words"\n\n[[P1]]'],
    ["an inch mark flipping the quote state", '5" paddle. He said "great. Buy it" [[P1]]'],
    ["single quotes", "'Totally fake words' [[P1]]"],
    ["guillemets", "«Totally fake words» [[P1]]"],
    ["an apostrophe inside single quotes", "'they’re fake words' [[P1]]"],
  ])("never keeps an unverified quote next to a valid marker: %s", (_name, body) => {
    const out = validateCitations(body, posts, narratives);
    expect(out.bodyMd).not.toMatch(/fake|great/);
    expect(out.dropped.length).toBeGreaterThan(0);
    expect(out.kept).toBe(0);
  });

  it("keeps verified quotes across lines and punctuation, keeps list structure, and does not count short or stitched quotes", () => {
    const wrapped = validateCitations('> "The grit wore down after two weeks…\n> and the edge guard cracked". [[P1]]', posts, narratives);
    expect([wrapped.kept, wrapped.dropped]).toEqual([1, []]);
    expect(wrapped.bodyMd).toBe('> "The grit wore down after two weeks…\n> and the edge guard cracked". [[P1]]');
    const list = validateCitations(['- Good: "it beats my old paddle" [[P2]]', '- Bad: "the paddle is flawless" [[P1]]', "- Plain point."].join("\n"), posts, narratives);
    expect(list.bodyMd).toBe(['- Good: "it beats my old paddle" [[P2]]', "- Plain point."].join("\n"));
    expect(validateCitations('"the grit" [[P1]]', posts, narratives)).toMatchObject({ kept: 0, dropped: [] });
    expect(quoteMatches("the … grit … cracked", posts[0]?.content ?? "")).toBe(false);
    expect(validateCitations("The pros' choice is solid. Players’ views split. [[P1]]", posts, narratives)).toMatchObject({ bodyMd: "The pros' choice is solid. Players’ views split. [[P1]]", dropped: [] });
    expect(validateCitations("Paragraph one.\n\nParagraph two, it’s plain [[N1]].", posts, narratives).bodyMd).toBe("Paragraph one.\n\nParagraph two, it’s plain [[N1]].");
  });

  it("stays fast on adversarial 6,000-character bodies", () => {
    const bodies = ["“".repeat(6000), '"'.repeat(6000), 'a. "b. '.repeat(850), "[[P1]] ".repeat(850), "'x ".repeat(2000), `${"x".repeat(1190)}"`.repeat(5)];
    const started = performance.now();
    for (const body of bodies) validateCitations(body, posts, narratives);
    expect(performance.now() - started).toBeLessThan(1500);
  });

  it("emits top-up quotes that validate again even when the posts contain quotes", () => {
    const eligible = Array.from({ length: 10 }, (_, i) => ({ ref: `P${i + 1}`, postId: `p${i}`, content: `He said "wow" about paddle ${i + 1}, and «really» meant it\nwith a “big” smile on court.`, engagement: i }));
    const block = topUpQuotes({ validatedQuotes: 0, eligible, alreadyQuoted: new Set() }) ?? "";
    expect(validateCitations(block, eligible, [])).toMatchObject({ kept: 10, dropped: [] });
  });

  it("tops up to 10 quotes from the most engaged eligible posts and prints the last 4 hex characters (addendum G3)", () => {
    const eligible = Array.from({ length: 12 }, (_, i) => ({ ref: `P${i + 1}`, postId: `p${i}`, content: `Post number ${i + 1} says something long enough to quote here.`, engagement: i }));
    const block = topUpQuotes({ validatedQuotes: 7, eligible, alreadyQuoted: new Set(["P12"]) });
    expect(block?.split("\n").filter((l) => l.startsWith(">")).map((l) => l.slice(-6))).toEqual(["[[P11]]", "[[P10]]", "[[P9]]"].map((r) => r.slice(-6)));
    expect(topUpQuotes({ validatedQuotes: 10, eligible, alreadyQuoted: new Set() })).toBeNull();
    expect(printMarker("019a0f3e-5b2c-7d11-8e9f-0123456789ab")).toBe("[post 89ab]");
  });
});
