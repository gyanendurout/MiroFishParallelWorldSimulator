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

  it("tops up to 10 quotes from the most engaged eligible posts and prints the last 4 hex characters (addendum G3)", () => {
    const eligible = Array.from({ length: 12 }, (_, i) => ({ ref: `P${i + 1}`, postId: `p${i}`, content: `Post number ${i + 1} says something long enough to quote here.`, engagement: i }));
    const block = topUpQuotes({ validatedQuotes: 7, eligible, alreadyQuoted: new Set(["P12"]) });
    expect(block?.split("\n").filter((l) => l.startsWith(">")).map((l) => l.slice(-6))).toEqual(["[[P11]]", "[[P10]]", "[[P9]]"].map((r) => r.slice(-6)));
    expect(topUpQuotes({ validatedQuotes: 10, eligible, alreadyQuoted: new Set() })).toBeNull();
    expect(printMarker("019a0f3e-5b2c-7d11-8e9f-0123456789ab")).toBe("[post 89ab]");
  });
});
