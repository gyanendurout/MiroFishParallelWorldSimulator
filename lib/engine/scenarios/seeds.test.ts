// lib/engine/scenarios/seeds.test.ts
import { beforeEach, describe, expect, it, vi } from "vitest";

import { fetchUrlSafely } from "@/lib/ingest/url-fetch";
import { parseDocument } from "@/lib/ingest/parse";
import { validateUpload } from "@/lib/ingest/upload";
import { ValidationError } from "@/lib/utils/errors";

import { normalizeSeedText, prepareSeed } from "./seeds";

vi.mock("@/lib/ingest/upload", () => ({ validateUpload: vi.fn() }));
vi.mock("@/lib/ingest/parse", () => ({ parseDocument: vi.fn() }));
vi.mock("@/lib/ingest/url-fetch", () => ({ fetchUrlSafely: vi.fn() }));

describe("normalizeSeedText (DM §4.2)", () => {
  it("applies NFC, converts CRLF and collapses ≥ 3 blank lines to 2", () => {
    expect(normalizeSeedText("a\r\n\r\n\r\n\r\n\r\nb\r\nc")).toBe("a\n\n\nb\nc");
    expect(normalizeSeedText("  Café \n")).toBe("Café");
  });
});

describe("prepareSeed (Phase 3 plan Appendix B contract over Phase 1 ingest)", () => {
  beforeEach(() => {
    vi.mocked(validateUpload).mockReturnValue({
      kind: "pdf",
      stem: "launch-notes",
      safeName: "launch-notes.pdf",
      mimeType: "application/pdf",
      byteSize: 3,
      bytes: new Uint8Array([1, 2, 3]),
    });
    vi.mocked(parseDocument).mockResolvedValue({
      title: null,
      text: "Page one.\r\n\r\n\r\n\r\nPage two.",
      warnings: ["2 images ignored"],
    });
    vi.mocked(fetchUrlSafely).mockResolvedValue({
      text: "Article body.",
      title: "Review",
      warnings: [],
      finalUrl: "https://example.com/r",
      contentType: "text/html",
      fetchedAt: new Date("2026-10-18T10:00:00Z"),
      byteSize: 2048,
    });
  });

  it("prepares pasted text with counts, a SHA-256 hash and a first-line title", async () => {
    const seed = await prepareSeed({
      kind: "text",
      text: "\n  Kestrel launch notes\nPrice is $249.\r\n",
    });
    expect(seed).toMatchObject({
      kind: "text",
      title: "Kestrel launch notes",
      filename: null,
      mimeType: null,
      sourceUrl: null,
      byteSize: null,
      parseWarnings: [],
    });
    expect(seed).toMatchObject({
      contentText: "Kestrel launch notes\nPrice is $249.",
      charCount: 35,
      wordCount: 6,
      tokenEstimate: 9,
    });
    expect(seed.contentHash).toMatch(/^[0-9a-f]{64}$/);
  });

  it("prepares a validated, parsed upload", async () => {
    const seed = await prepareSeed({
      kind: "file",
      filename: "Launch Notes.pdf",
      declaredType: "application/pdf",
      bytes: new Uint8Array([1, 2, 3]),
    });
    expect(seed).toMatchObject({
      kind: "file",
      title: "launch-notes",
      filename: "launch-notes.pdf",
      mimeType: "application/pdf",
      byteSize: 3,
      contentText: "Page one.\n\n\nPage two.",
      parseWarnings: ["2 images ignored"],
    });
  });

  it("prepares a fetched URL", async () => {
    const seed = await prepareSeed({ kind: "url", url: "https://example.com/r?x=1" });
    expect(seed).toMatchObject({
      kind: "url",
      title: "Review",
      sourceUrl: "https://example.com/r?x=1",
      finalUrl: "https://example.com/r",
      mimeType: "text/html",
      byteSize: 2048,
    });
    expect(seed.fetchedAt?.toISOString()).toBe("2026-10-18T10:00:00.000Z");
  });

  it("rejects documents without text (reason no_text)", async () => {
    await expect(prepareSeed({ kind: "text", text: " \n\t " })).rejects.toBeInstanceOf(
      ValidationError,
    );
  });
});
