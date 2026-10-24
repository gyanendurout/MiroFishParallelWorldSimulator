// lib/engine/scenarios/seeds.hash.test.ts — real ingest, no mocks (ruling after Phase 2 G2: one text normaliser for every seed kind)
import { describe, expect, it } from "vitest";

import { prepareSeed } from "./seeds";

/** Trailing blanks, CRLF and a run of blank lines: the cases the ingest normaliser handles. */
const TEXT =
  "Kestrel launch notes  \r\nPrice is $249.\t\r\n\r\n\r\n\r\n\r\nReviews arrive next week.   \r\n";

describe("prepareSeed: pasted text and the same text uploaded as .txt", () => {
  it("normalise to the same content and the same contentHash", async () => {
    const pasted = await prepareSeed({ kind: "text", text: TEXT, title: "Notes" });
    const uploaded = await prepareSeed({
      kind: "file",
      filename: "notes.txt",
      declaredType: "text/plain",
      bytes: new TextEncoder().encode(TEXT),
      title: "Notes",
    });
    expect(pasted.contentText).toBe(
      "Kestrel launch notes\nPrice is $249.\n\n\nReviews arrive next week.",
    );
    expect([uploaded.contentText, uploaded.contentHash]).toEqual([
      pasted.contentText,
      pasted.contentHash,
    ]);
  });
});
