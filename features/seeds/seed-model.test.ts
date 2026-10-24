import { describe, expect, it } from "vitest";

import {
  countWords,
  pastedTextError,
  precheckFiles,
  seedSourceLabel,
  seedSummary,
  urlErrorMessage,
} from "./seed-model";

const file = (name: string, size: number) => ({ name, size });

describe("precheckFiles (FR-SEED-01/02; the server checks again)", () => {
  it("accepts supported files up to 4 MB and names the fix for the rest", () => {
    const result = precheckFiles([
      file("spec.pdf", 2_000_000),
      file("big.docx", 5_000_000),
      file("tool.exe", 10),
    ]);

    expect(result.accepted.map((f) => f.name)).toEqual(["spec.pdf"]);
    expect(result.rejected).toEqual([
      { name: "big.docx", reason: "File too large (max 4 MB)" },
      { name: "tool.exe", reason: "Unsupported file type. Use PDF, DOCX, TXT or MD." },
    ]);
  });

  it("accepts upper-case and Markdown extensions", () => {
    expect(precheckFiles([file("NOTES.MD", 1), file("a.markdown", 1)]).accepted).toHaveLength(2);
  });
});

describe("urlErrorMessage (UI §8.5: what happened + what to do)", () => {
  it.each([
    ["blocked_address", "This address can't be fetched."],
    [
      "fetch_timeout",
      "The site didn't answer within 10 seconds. Try again, or paste the text instead.",
    ],
    [
      "unsupported_content_type",
      "That link isn't a web page or text file. Paste the text instead.",
    ],
  ])("explains %s", (reason, message) => {
    expect(urlErrorMessage({ code: "VALIDATION", message: "x", details: { reason } })).toBe(
      message,
    );
  });

  it("explains an oversized page", () => {
    expect(urlErrorMessage({ code: "LIMIT_EXCEEDED", message: "x" })).toBe(
      "That page is over 5 MB. Paste the part you need instead.",
    );
  });

  it("falls back to the server's safe message", () => {
    expect(urlErrorMessage({ code: "CONFLICT", message: "This seed is already here." })).toBe(
      "This seed is already here.",
    );
  });
});

describe("helpers", () => {
  it("counts words", () => {
    expect(countWords("  Foam cores have\nchanged the market. ")).toBe(6);
    expect(countWords("   ")).toBe(0);
  });

  it("labels the source", () => {
    expect(
      seedSourceLabel({
        kind: "url",
        sourceUrl: "https://www.example.com/paddle-review",
        byteSize: null,
      }),
    ).toBe("example.com");
    expect(seedSourceLabel({ kind: "file", sourceUrl: null, byteSize: 2_202_009 })).toBe("2.1 MB");
    expect(seedSourceLabel({ kind: "text", sourceUrl: null, byteSize: null })).toBe("Pasted text");
    expect(seedSourceLabel({ kind: "url", sourceUrl: "not a url", byteSize: null })).toBe(
      "not a url",
    );
  });

  it("asks for at least 50 characters of pasted text (API §1.6)", () => {
    expect(pastedTextError("too short")).toBe("Paste at least 50 characters.");
    expect(pastedTextError("x".repeat(50))).toBeNull();
  });

  it("sums the seeds for the wizard summary", () => {
    expect(seedSummary([{ wordCount: 10 }, { wordCount: 32 }])).toEqual({ count: 2, words: 42 });
  });
});
