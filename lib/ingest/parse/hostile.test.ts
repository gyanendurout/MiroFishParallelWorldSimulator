import { Readability } from "@mozilla/readability";
import mammoth from "mammoth";
import { afterEach, describe, expect, it, vi } from "vitest";

import { buildDocx, bytes } from "@/tests/fixtures/ingest/build";
import {
  FOUR_MB,
  HOSTILE_BUDGET_MS,
  MIB,
  PDF_TEXT_BUDGET_MS,
  imageBombPdf,
  manyEntriesDocx,
  manyPagesPdf,
  manyStreamsPdf,
  patchCentral,
  spreadBombDocx,
  streamBombPdf,
  textFloodPdf,
  timed,
  zipBombDocx,
} from "@/tests/fixtures/ingest/hostile";

import { parseDocument } from "./index";
import { parseMarkdown } from "./markdown";
import { normalizeSeedText } from "./text";

const corrupt = { code: "VALIDATION", details: { reason: "corrupt_file" } };

afterEach(() => {
  vi.restoreAllMocks();
});

describe("hostile text finishes in linear time (T1.8 I1, ReDoS)", () => {
  it("normalises 4 MB of spaces and tabs that never reach a line end within 500 ms of CPU", async () => {
    const text = `a${" \t".repeat(FOUR_MB / 2)}b`;

    const { cpuMs, value } = await timed(() => normalizeSeedText(text));

    expect(cpuMs).toBeLessThan(HOSTILE_BUDGET_MS);
    expect(value).toBe(text);
  });

  it("still drops trailing spaces and tabs at every line end", () => {
    expect(normalizeSeedText("one \t \ntwo\t\nthree  ")).toBe("one\ntwo\nthree");
  });

  it.each([
    ["unclosed image openers", "![".repeat(FOUR_MB / 2)],
    ["image links that never close", "![a](".repeat(FOUR_MB / 5)],
    ["front matter that never closes", `---\n${"x".repeat(FOUR_MB)}`],
  ])("parses 4 MB of %s in Markdown within 500 ms of CPU", async (_label, hostile) => {
    const { cpuMs, error } = await timed(() => parseMarkdown(bytes(hostile)));

    expect(error).toBeUndefined();
    expect(cpuMs).toBeLessThan(HOSTILE_BUDGET_MS);
  });
});

describe("Word zip bombs are refused before mammoth inflates anything (T1.8 I2)", () => {
  /** Central directory fields of the third entry, word/document.xml (buildDocx order). */
  const DOCUMENT_ENTRY = 2;

  it("refuses a document that inflates past 10 MB while its directory declares 1 KB", async () => {
    const extract = vi.spyOn(mammoth, "extractRawText");
    const bomb = zipBombDocx(16 * MIB);

    const { cpuMs, error } = await timed(() => parseDocument({ kind: "docx", bytes: bomb }));

    expect(error).toMatchObject({
      ...corrupt,
      message: "This Word file expands to more than 10 MB.",
    });
    expect(cpuMs).toBeLessThan(HOSTILE_BUDGET_MS);
    expect(extract).not.toHaveBeenCalled();
  });

  it("counts every entry against one shared 10 MB budget", async () => {
    const spread = spreadBombDocx(4, 3 * MIB);

    const { cpuMs, error } = await timed(() => parseDocument({ kind: "docx", bytes: spread }));

    expect(error).toMatchObject(corrupt);
    expect(cpuMs).toBeLessThan(HOSTILE_BUDGET_MS);
  });

  it("refuses a Word file with more than 1,000 entries", async () => {
    const { cpuMs, error } = await timed(() =>
      parseDocument({ kind: "docx", bytes: manyEntriesDocx(1_000) }),
    );

    expect(error).toMatchObject(corrupt);
    expect(cpuMs).toBeLessThan(HOSTILE_BUDGET_MS);
  });

  it("reads a deflated Word file that stays inside the budget", async () => {
    const docx = buildDocx(
      ["Kestrel launch brief", "The Apex costs $249."],
      { "word/media/image1.png": "png" },
      {},
      { deflate: true },
    );

    await expect(parseDocument({ kind: "docx", bytes: docx })).resolves.toEqual({
      title: null,
      text: "Kestrel launch brief\n\nThe Apex costs $249.",
      warnings: ["1 image ignored"],
    });
  });

  it.each([
    ["an unsupported compression method", { at: 10, bytes: 2, value: 12 }, true],
    ["data that runs past the end of the file", { at: 20, bytes: 4, value: 0x7fffffff }, true],
    ["a local header that is not there", { at: 42, bytes: 4, value: 1 }, true],
    ["stored bytes that claim to be deflated", { at: 10, bytes: 2, value: 8 }, false],
  ] as const)("reports an entry with %s as a corrupt Word file", async (_label, field, deflate) => {
    const docx = buildDocx(["Kestrel"], {}, {}, { deflate });

    const damaged = patchCentral(docx, DOCUMENT_ENTRY, field);

    await expect(parseDocument({ kind: "docx", bytes: damaged })).rejects.toMatchObject(corrupt);
  });
});

describe("PDF stream bombs, page floods and text floods are refused quickly (T1.8 I2)", () => {
  it("refuses a PDF whose content stream inflates past 64 MB before pdf.js decodes it", async () => {
    const bomb = streamBombPdf(72 * MIB);

    const { cpuMs, error } = await timed(() => parseDocument({ kind: "pdf", bytes: bomb }));

    expect(error).toMatchObject({ ...corrupt, message: "This PDF expands to more than 64 MB." });
    expect(cpuMs).toBeLessThan(HOSTILE_BUDGET_MS);
  });

  it("refuses a PDF with more than 4,000 streams to measure", async () => {
    const crowded = manyStreamsPdf(4_000);

    const { cpuMs, error } = await timed(() => parseDocument({ kind: "pdf", bytes: crowded }));

    expect(error).toMatchObject(corrupt);
    expect(cpuMs).toBeLessThan(HOSTILE_BUDGET_MS);
  });

  it("does not count image streams, which text extraction never decodes", async () => {
    const pictured = imageBombPdf("Kestrel Apex launch brief", 72 * MIB);

    await expect(parseDocument({ kind: "pdf", bytes: pictured })).resolves.toMatchObject({
      text: "Kestrel Apex launch brief",
    });
  });

  it("refuses a PDF with more than 200 pages before extracting any", async () => {
    const { cpuMs, error } = await timed(() =>
      parseDocument({ kind: "pdf", bytes: manyPagesPdf(201) }),
    );

    expect(error).toMatchObject({
      code: "LIMIT_EXCEEDED",
      status: 422,
      details: { reason: "too_many_pages", limit: "MAX_PDF_PAGES", max: 200, actual: 201 },
    });
    expect(cpuMs).toBeLessThan(HOSTILE_BUDGET_MS);
  });

  it("stops extracting a PDF as soon as its text passes the character cap", async () => {
    const flood = textFloodPdf(4 * FOUR_MB);

    const { cpuMs, error } = await timed(() =>
      parseDocument({ kind: "pdf", bytes: flood, maxChars: 20_000 }),
    );

    expect(error).toMatchObject({
      code: "LIMIT_EXCEEDED",
      status: 422,
      details: { limit: "MAX_SEED_CHARS", max: 20_000 },
    });
    expect(cpuMs).toBeLessThan(PDF_TEXT_BUDGET_MS);
  });
});

describe("HTML too deep, too wide or too large is refused before linkedom parses it (T1.8 I3)", () => {
  const page = (body: string) => bytes(`<html><body>${body}</body></html>`);
  const parseHtmlPage = (body: string) => parseDocument({ kind: "html", bytes: page(body) });

  it.each([
    ["600,000 nested divs", "<div>".repeat(600_000)],
    ["paragraphs nested in bold text", "<p><b>".repeat(60)],
    ["self-closing divs, which HTML still opens", "<div/>".repeat(101)],
    ["divs whose quoted attributes hold '>'", '<div title="1 > 0">'.repeat(101)],
  ])("refuses %s quickly as too deeply nested", async (_label, body) => {
    const { cpuMs, error } = await timed(() => parseHtmlPage(`${body}Kestrel`));

    expect(error).toMatchObject({ ...corrupt, message: "This page is too complex to read." });
    expect(cpuMs).toBeLessThan(HOSTILE_BUDGET_MS);
  });

  it("refuses a page with more than 100,000 elements quickly", async () => {
    const { cpuMs, error } = await timed(() => parseHtmlPage("<p>a</p>".repeat(100_001)));

    expect(error).toMatchObject(corrupt);
    expect(cpuMs).toBeLessThan(HOSTILE_BUDGET_MS);
  });

  it("refuses a page larger than the 3 MB parse budget with 413", async () => {
    const { cpuMs, error } = await timed(() => parseHtmlPage(`<p>${"x".repeat(3_200_000)}</p>`));

    expect(error).toMatchObject({
      code: "LIMIT_EXCEEDED",
      status: 413,
      details: { reason: "response_too_large", limit: "HTML_PARSE_MAX_CHARS", max: 3_145_728 },
    });
    expect(cpuMs).toBeLessThan(HOSTILE_BUDGET_MS);
  });

  it("reads long flat pages whose end tags HTML implies (p, li, td, tr)", async () => {
    const lists = `<ul>${"<li>Apex costs $249".repeat(500)}</ul>`;
    const table = `<table>${"<tr><td>Kestrel<td>Apex".repeat(500)}</table>`;
    const prose = "<p>The paddle ships in March".repeat(500);

    await expect(
      parseHtmlPage(`<article>${prose}${lists}${table}</article>`),
    ).resolves.toMatchObject({ text: expect.stringContaining("The paddle ships in March") });
  });

  it("does not count tags inside scripts, styles, comments or SVG self-closing shapes", async () => {
    const hidden = "<div>".repeat(1_000);
    const svg = `<svg>${'<path d="M0 0"/>'.repeat(500)}</svg>`;
    const body = `<script>${hidden}</script><style>${hidden}</style><!--${hidden}-->${svg}`;

    await expect(
      parseHtmlPage(`${body}<article><p>Kestrel Apex costs $249 at launch.</p></article>`),
    ).resolves.toMatchObject({ text: "Kestrel Apex costs $249 at launch." });
  });

  it("reports a parser failure as an unreadable page", async () => {
    vi.spyOn(Readability.prototype, "parse").mockImplementation(() => {
      throw new RangeError("Maximum call stack size exceeded");
    });

    await expect(parseHtmlPage("<article><p>Kestrel</p></article>")).rejects.toMatchObject({
      ...corrupt,
      message: "This page could not be read.",
    });
  });
});
