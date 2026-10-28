import { describe, expect, it } from "vitest";

import { linkCitations, postHref, uncitedQuotes } from "./citations";

const POST = "0192f1c4-aaaa-7bbb-8ccc-00000000ab12";

describe("linkCitations (EN §17.6 markers → numbered sidenotes)", () => {
  it("numbers posts by first appearance, reuses numbers and keeps narratives as readouts", () => {
    const body = 'Club players balk [[P12]]. "Worth the spin" [[P3]] and again [[P12]]; narrative [[N2]] grows.';

    const { markdown, notes } = linkCitations(body, [{ ref: "P12", postId: POST, quote: "Too steep" }]);

    expect(markdown).toBe('Club players balk [1](#cite-P12). "Worth the spin" [2](#cite-P3) and again [1](#cite-P12); narrative `N2` grows.');
    expect(notes).toEqual([
      { number: 1, ref: "P12", postId: POST, short: "ab12", quote: "Too steep" },
      { number: 2, ref: "P3", postId: null, short: null, quote: null },
    ]);
  });
});

describe("uncitedQuotes (PD-21: evidence not cited in the prose, at most 3)", () => {
  it("skips cited refs and entries without a quote", () => {
    const evidence = ["P12", "P7", "P8", "P9", "P10", "P11"].map((ref) => ({ ref, postId: POST, quote: ref === "P8" ? null : `quote ${ref}` }));

    expect(uncitedQuotes("Balk [[P12]].", evidence).map((entry) => entry.ref)).toEqual(["P7", "P9", "P10"]);
  });
});

describe("postHref (G2)", () => {
  it("opens the post in replica 0 of the group by default", () => {
    expect(postHref("g1", POST)).toBe(`/runs/g1?replica=0&post=${POST}`);
  });

  it("opens the post in the replica R23 reports for it", () => {
    expect(postHref("g1", POST, 2)).toBe(`/runs/g1?replica=2&post=${POST}`);
  });
});
