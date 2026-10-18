import { describe, expect, it } from "vitest";

import { INGEST_LIMITS } from "@/lib/config/limits";
import { buildDocx, buildPdf, buildZip, bytes } from "@/tests/fixtures/ingest/build";

import { MIME_TYPES, detectFileType } from "./detect";
import { sanitizeFilename, validateUpload } from "./upload";

function failure(fn: () => unknown): unknown {
  try {
    fn();
  } catch (error) {
    return error;
  }
  throw new Error("expected the call to throw");
}

const unsupported = { code: "VALIDATION", status: 400, details: { reason: "unsupported_type" } };

describe("detectFileType (API.md section 1.6)", () => {
  it.each([
    ["brief.pdf", "application/pdf", buildPdf(["x"]), "pdf"],
    ["brief.docx", MIME_TYPES.docx, buildDocx(["x"]), "docx"],
    ["brief.docx", "application/octet-stream", buildDocx(["x"]), "docx"],
    ["notes.md", "text/markdown", bytes("# x"), "markdown"],
    ["notes.markdown", null, bytes("# x"), "markdown"],
    ["notes.txt", "text/plain; charset=utf-8", bytes("x"), "text"],
  ] as const)("accepts %s declared as %s", (filename, declaredType, data, kind) => {
    expect(detectFileType({ bytes: data, filename, declaredType }).kind).toBe(kind);
  });

  it("trusts magic bytes over the extension and the declared MIME", () => {
    const cases = [
      { bytes: bytes("hello"), filename: "fake.pdf", declaredType: "application/pdf" },
      { bytes: buildZip({ "a.txt": "x" }), filename: "fake.docx", declaredType: MIME_TYPES.docx },
      { bytes: buildPdf(["x"]), filename: "brief.pdf", declaredType: "image/png" },
      { bytes: bytes("a\u0000b"), filename: "notes.txt", declaredType: "text/plain" },
      { bytes: bytes("MZ"), filename: "setup.exe", declaredType: "application/octet-stream" },
    ];

    for (const input of cases)
      expect(failure(() => detectFileType(input))).toMatchObject(unsupported);
  });
});

describe("validateUpload", () => {
  it("refuses files over 4 MB with 413 LIMIT_EXCEEDED before parsing them", () => {
    const big = { bytes: new Uint8Array(INGEST_LIMITS.maxUploadBytes + 1), filename: "big.txt" };

    expect(failure(() => validateUpload(big))).toMatchObject({
      code: "LIMIT_EXCEEDED",
      status: 413,
      details: { reason: "upload_too_large", limit: "MAX_UPLOAD_BYTES" },
    });
  });

  it("strips paths and control characters from the file name and derives the title", () => {
    const upload = validateUpload({
      bytes: bytes("Kestrel"),
      filename: "..\\..\\secret\\Apex\u0007 brief.txt",
      declaredType: "text/plain",
    });

    expect(upload).toMatchObject({
      kind: "text",
      mimeType: "text/plain",
      safeName: "Apex brief.txt",
      stem: "Apex brief",
      byteSize: 7,
    });
    expect(sanitizeFilename("/\u0001")).toBe("upload");
  });
});
