import { describe, expect, it } from "vitest";

import {
  INJECTION_TEXT,
  SAMPLE_HTML,
  SAMPLE_MARKDOWN,
  buildDocx,
  buildPdf,
  buildScannedPdf,
  buildZip,
  bytes,
} from "@/tests/fixtures/ingest/build";

import { parseDocument } from "./index";
import { normalizeSeedText } from "./text";

const reason = (value: string) => ({ code: "VALIDATION", details: { reason: value } });

describe("normalizeSeedText (DATA_MODEL.md section 4.2)", () => {
  it("applies NFC, LF line ends, no trailing spaces and at most two blank lines", () => {
    expect(normalizeSeedText("Café  \r\nline\r\n\r\n\r\n\r\n\r\nend \n")).toBe(
      "Café\nline\n\n\nend",
    );
  });
});

describe("parseDocument", () => {
  it("keeps plain text verbatim, including instructions aimed at the model", async () => {
    await expect(parseDocument({ kind: "text", bytes: bytes(INJECTION_TEXT) })).resolves.toEqual({
      title: null,
      text: INJECTION_TEXT,
      warnings: [],
    });
  });

  it("rejects text that is not UTF-8, contains NUL bytes or is blank", async () => {
    await expect(
      parseDocument({ kind: "text", bytes: new Uint8Array([0xc3, 0x28]) }),
    ).rejects.toMatchObject(reason("unsupported_type"));
    await expect(parseDocument({ kind: "text", bytes: bytes("a\u0000b") })).rejects.toMatchObject(
      reason("unsupported_type"),
    );
    await expect(parseDocument({ kind: "text", bytes: bytes(" \n\n ") })).rejects.toMatchObject(
      reason("no_text"),
    );
  });

  it("drops front matter and images from Markdown and takes the first heading as title", async () => {
    const doc = await parseDocument({ kind: "markdown", bytes: bytes(SAMPLE_MARKDOWN) });

    expect(doc.title).toBe("Kestrel Apex launch brief");
    expect(doc.text).toBe(
      "# Kestrel Apex launch brief\n\n\nThe **Apex** paddle costs $249 and ships on 3 March.\n\n\nRetail partners: Fieldhouse and Rally Supply.",
    );
    expect(doc.warnings).toEqual(["images ignored"]);
  });

  it("extracts the text layer of a PDF", async () => {
    const doc = await parseDocument({
      kind: "pdf",
      bytes: buildPdf(["Kestrel launch brief", "The Apex costs $249."]),
    });

    expect(doc.text).toContain("Kestrel launch brief");
    expect(doc.text).toContain("The Apex costs $249.");
  });

  it("asks for OCR when a PDF has no text layer and reports unreadable PDFs", async () => {
    await expect(parseDocument({ kind: "pdf", bytes: buildScannedPdf() })).rejects.toMatchObject(
      reason("no_text"),
    );
    await expect(
      parseDocument({ kind: "pdf", bytes: bytes("%PDF-1.4 truncated") }),
    ).rejects.toMatchObject(reason("corrupt_file"));
  });

  it("extracts paragraphs from a Word file and reports ignored images", async () => {
    const docx = buildDocx(["Kestrel launch brief", "The Apex costs $249."], {
      "word/media/image1.png": "png",
    });

    await expect(parseDocument({ kind: "docx", bytes: docx })).resolves.toEqual({
      title: null,
      text: "Kestrel launch brief\n\nThe Apex costs $249.",
      warnings: ["1 image ignored"],
    });
  });

  it("refuses a Word file whose entries expand past 50 MB", async () => {
    const bomb = buildDocx(["x"], {}, { "word/document.xml": 60 * 1024 * 1024 });

    await expect(parseDocument({ kind: "docx", bytes: bomb })).rejects.toMatchObject(
      reason("corrupt_file"),
    );
  });

  it("keeps only the main article of an HTML page, one paragraph per block", async () => {
    const doc = await parseDocument({ kind: "html", bytes: bytes(SAMPLE_HTML) });

    expect(doc.title).toMatch(/^Kestrel review/);
    expect(doc.text).toContain("The Apex paddle from Kestrel costs $249");
    expect(doc.text).not.toMatch(/window\.track|color: red|Deals|Copyright/);
    expect(doc.text.split("\n\n").length).toBeGreaterThanOrEqual(3);
  });
});

describe("parseDocument edge cases", () => {
  const html = (body: string, head = "") =>
    bytes(`<html><head>${head}</head><body>${body}</body></html>`);

  it("falls back to the article's text when it has no block elements", async () => {
    const page = html("<div>Kestrel Apex costs $249 and ships in March for clubs.</div>");

    await expect(parseDocument({ kind: "html", bytes: page })).resolves.toEqual({
      title: null,
      text: "Kestrel Apex costs $249 and ships in March for clubs.",
      warnings: [],
    });
  });

  it("has no title when the page has no usable one", async () => {
    const untitled = html("<article><p>Paragraph one.</p><p>Paragraph two.</p></article>");
    const blank = html("<p>Only one short paragraph.</p>", "<title>   </title>");

    expect((await parseDocument({ kind: "html", bytes: untitled })).title).toBeNull();
    expect((await parseDocument({ kind: "html", bytes: blank })).title).toBeNull();
  });

  it("refuses an HTML page without readable text", async () => {
    const empty = html("", "<title>Empty page</title>");

    await expect(parseDocument({ kind: "html", bytes: empty })).rejects.toMatchObject(
      reason("no_text"),
    );
  });

  it("reads Markdown without a heading and refuses Markdown with nothing but metadata", async () => {
    await expect(
      parseDocument({ kind: "markdown", bytes: bytes("Just text, no heading.") }),
    ).resolves.toEqual({ title: null, text: "Just text, no heading.", warnings: [] });
    await expect(
      parseDocument({ kind: "markdown", bytes: bytes("---\nauthor: x\n---\n![hero](a.png)\n") }),
    ).rejects.toMatchObject(reason("no_text"));
  });

  it("counts every ignored Word image and refuses a Word file without text", async () => {
    const images = { "word/media/a.png": "a", "word/media/b.png": "b" };

    await expect(
      parseDocument({ kind: "docx", bytes: buildDocx(["Kestrel"], images) }),
    ).resolves.toMatchObject({ text: "Kestrel", warnings: ["2 images ignored"] });
    await expect(parseDocument({ kind: "docx", bytes: buildDocx([""]) })).rejects.toMatchObject(
      reason("no_text"),
    );
  });

  it.each([
    ["a ZIP without word/document.xml", buildZip({ "a.txt": "x" })],
    ["a document that is not XML", buildZip({ "word/document.xml": "<<<not xml" })],
    ["bytes that are not a ZIP", bytes("not a zip at all, just text that is long enough")],
  ])("reports %s as a corrupt Word file", async (_label, data) => {
    await expect(parseDocument({ kind: "docx", bytes: data })).rejects.toMatchObject(
      reason("corrupt_file"),
    );
  });

  it("reports a Word file whose central directory is damaged as corrupt", async () => {
    const docx = buildDocx(["Kestrel"]);
    const view = new DataView(docx.buffer, docx.byteOffset, docx.byteLength);
    const directoryOffset = view.getUint32(docx.length - 22 + 16, true);
    const damaged = docx.slice();
    new DataView(damaged.buffer).setUint32(directoryOffset, 0, true);

    await expect(parseDocument({ kind: "docx", bytes: damaged })).rejects.toMatchObject(
      reason("corrupt_file"),
    );
  });
});
