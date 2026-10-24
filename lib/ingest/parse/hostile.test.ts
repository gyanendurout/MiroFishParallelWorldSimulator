import { deflateSync } from "node:zlib";

import { Readability } from "@mozilla/readability";
import mammoth from "mammoth";
import { getDocumentProxy } from "unpdf";
import { afterEach, describe, expect, it, vi } from "vitest";

import { buildDocx, buildPdf, bytes } from "@/tests/fixtures/ingest/build";
import {
  BYPASS_BUDGET_MS,
  FOUR_MB,
  HEAVY_BUDGET_MS,
  HOSTILE_BUDGET_MS,
  decoyDirectoryDocx,
  duplicateNameDocx,
  hiddenRecordDocx,
  MIB,
  blankItemStream,
  contentStreamPdf,
  imageBombPdf,
  nestedFlatePdf,
  wideWindowBombPdf,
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

// CPU budgets are asserted on a loaded machine: a starved run is retried, a super-linear parser fails every run.
const TIMING_RETRY = { retry: 2 } as const;

describe("hostile text finishes in linear time (T1.8 I1, ReDoS)", TIMING_RETRY, () => {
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

describe("Word zip bombs are refused before mammoth inflates anything (T1.8 I2)", TIMING_RETRY, () => {
  /** Central directory fields of the third entry, word/document.xml (buildDocx order). */
  const DOCUMENT_ENTRY = 2;

  it("refuses a document that inflates past 10 MB while its directory declares 1 KB", async () => {
    const extract = vi.spyOn(mammoth, "extractRawText");
    const bomb = zipBombDocx(16 * MIB);

    const { cpuMs, error } = await timed(() => parseDocument({ kind: "docx", bytes: bomb }), 3, HEAVY_BUDGET_MS);

    expect(error).toMatchObject({
      ...corrupt,
      message: "This Word file expands to more than 10 MB.",
    });
    expect(cpuMs).toBeLessThan(HEAVY_BUDGET_MS);
    expect(extract).not.toHaveBeenCalled();
  });

  it("counts every entry against one shared 10 MB budget", async () => {
    const spread = spreadBombDocx(4, 3 * MIB);

    const { cpuMs, error } = await timed(() => parseDocument({ kind: "docx", bytes: spread }), 3, HEAVY_BUDGET_MS);

    expect(error).toMatchObject(corrupt);
    expect(cpuMs).toBeLessThan(HEAVY_BUDGET_MS);
  });

  it.each([
    ["an end record that points at a decoy directory (T1.9)", () => decoyDirectoryDocx(16 * MIB)],
    ["a 4th central record the end record does not count (T1.9)", () => hiddenRecordDocx(16 * MIB)],
    ["two entries with the same name (T1.9)", duplicateNameDocx],
  ])("refuses %s before mammoth reads it", async (_label, build) => {
    const extract = vi.spyOn(mammoth, "extractRawText");
    const crafted = build();

    const { cpuMs, error } = await timed(() => parseDocument({ kind: "docx", bytes: crafted }), 3, HEAVY_BUDGET_MS);

    expect(error).toMatchObject(corrupt);
    expect(cpuMs).toBeLessThan(HEAVY_BUDGET_MS);
    expect(extract).not.toHaveBeenCalled();
  });

  it.each([
    ["entry counts", 8, 2, 0xffff],
    ["directory size", 12, 4, 0xffffffff],
    ["directory offset", 16, 4, 0xffffffff],
  ] as const)(
    "refuses zip64 markers in the end record's %s (T1.9)",
    async (_label, at, size, max) => {
      const docx = buildDocx(["Kestrel"]);
      const marked = docx.slice();
      const view = new DataView(marked.buffer);
      const field = marked.length - 22 + at;
      if (size === 2) view.setUint16(field, max, true);
      else view.setUint32(field, max, true);

      await expect(parseDocument({ kind: "docx", bytes: marked })).rejects.toMatchObject(corrupt);
    },
  );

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

describe("PDF stream bombs, page floods and text floods are refused quickly (T1.8 I2)", TIMING_RETRY, () => {
  it("refuses a PDF whose content stream inflates past 64 MB before pdf.js decodes it", async () => {
    const bomb = streamBombPdf(72 * MIB);

    const { cpuMs, error } = await timed(() => parseDocument({ kind: "pdf", bytes: bomb }), 3, HEAVY_BUDGET_MS);

    expect(error).toMatchObject({ ...corrupt, message: "This PDF expands to more than 64 MB." });
    expect(cpuMs).toBeLessThan(HEAVY_BUDGET_MS);
  });

  it("refuses a PDF with more than 4,000 streams to measure", async () => {
    const crowded = manyStreamsPdf(4_000);

    const { cpuMs, error } = await timed(() => parseDocument({ kind: "pdf", bytes: crowded }));

    expect(error).toMatchObject(corrupt);
    expect(cpuMs).toBeLessThan(HOSTILE_BUDGET_MS);
  });

  it("counts image streams against their own, larger budget", async () => {
    const pictured = imageBombPdf("Kestrel Apex launch brief", 72 * MIB);

    await expect(parseDocument({ kind: "pdf", bytes: pictured })).resolves.toMatchObject({
      text: "Kestrel Apex launch brief",
    });
  });

  it("refuses image streams past 128 MB: a declared image is no exemption (T1.9)", async () => {
    const pictured = imageBombPdf("Kestrel Apex launch brief", 136 * MIB);

    const { cpuMs, error } = await timed(() => parseDocument({ kind: "pdf", bytes: pictured }), 3, HEAVY_BUDGET_MS);

    expect(error).toMatchObject({ ...corrupt, message: "This PDF expands to more than 128 MB." });
    expect(cpuMs).toBeLessThan(HEAVY_BUDGET_MS);
  });

  it("measures a stream whose zlib header announces a window pdf.js still accepts (T1.9)", async () => {
    const wide = wideWindowBombPdf(72 * MIB);

    const { cpuMs, error } = await timed(() => parseDocument({ kind: "pdf", bytes: wide }), 3, HEAVY_BUDGET_MS);

    expect(error).toMatchObject({ ...corrupt, message: "This PDF expands to more than 64 MB." });
    expect(cpuMs).toBeLessThan(HEAVY_BUDGET_MS);
  });

  it.each([
    ["a filter array of two filters", "/Filter [/ASCIIHexDecode /FlateDecode]"],
    ["a filter given by reference, which can hide an array", "/Filter 6 0 R"],
  ])("refuses a stream with %s (T1.9)", async (_label, dict) => {
    const hex = Buffer.from(deflateSync(Buffer.alloc(1_024, 0x20))).toString("hex");
    const chained = contentStreamPdf(dict, bytes(`${hex}>`));

    await expect(parseDocument({ kind: "pdf", bytes: chained })).rejects.toMatchObject(corrupt);
  });

  it("refuses a stream that inflates to more zlib data (T1.9)", async () => {
    const nested = nestedFlatePdf(16 * MIB);

    await expect(parseDocument({ kind: "pdf", bytes: nested })).rejects.toMatchObject(corrupt);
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
    // A 4 KB file: reading all 50,000 items costs about 1.8 s of CPU, stopping at the cap ~0.1 s.
    const flood = textFloodPdf(50_000);

    const { cpuMs, error } = await timed(
      () => parseDocument({ kind: "pdf", bytes: flood, maxChars: 1_000 }),
      1,
    );

    expect(error).toMatchObject({
      code: "LIMIT_EXCEEDED",
      status: 422,
      details: { limit: "MAX_SEED_CHARS", max: 1_000 },
    });
    expect(cpuMs).toBeLessThan(HEAVY_BUDGET_MS);
  });

  it("stops a flood of blank text items by its raw length (T1.9)", async () => {
    // pdf.js drops white-space glyphs, so the flood is modelled where it bites: 300,000 empty
    // end-of-line items from the page's text stream, which normalise to no visible text at all.
    const sample = await getDocumentProxy(buildPdf(["x"]));
    const pages = Object.getPrototypeOf(await sample.getPage(1)) as {
      streamTextContent: () => unknown;
    };
    await sample.loadingTask.destroy();
    vi.spyOn(pages, "streamTextContent").mockImplementation(() => blankItemStream(300_000));

    const { cpuMs, error } = await timed(
      () => parseDocument({ kind: "pdf", bytes: buildPdf(["Kestrel"]), maxChars: 5_000 }),
      1,
    );

    expect(error).toMatchObject({
      code: "LIMIT_EXCEEDED",
      details: { limit: "MAX_SEED_CHARS", max: 5_000 },
    });
    expect(cpuMs).toBeLessThan(HEAVY_BUDGET_MS);
  });
});

describe("HTML too deep, too wide or too large is refused before linkedom parses it (T1.8 I3)", TIMING_RETRY, () => {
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

  /** Shapes that fooled the hand-written T1.8 pre-scan: each nests ~99,000 deep in htmlparser2. */
  const N = 99_000;
  const divs = "<div>".repeat(N);
  it.each([
    ["SVG desc integration points", "<svg><desc/>".repeat(N)],
    ["SVG title integration points", "<svg><title/>".repeat(N)],
    ["SVG foreignObject integration points", "<svg><foreignObject/>".repeat(N)],
    ["MathML mi integration points", "<math><mi/>".repeat(N)],
    ["SVG groups ending in an unquoted '/'", "<svg><g a=/>".repeat(N)],
    ["SVG groups ending in an unquoted 'b/'", "<svg><g a=b/>".repeat(N)],
    ["divs named with a no-break space", "<div\u00a0></div>".repeat(N)],
    ["list items named with a vertical tab", "<li\u000b>".repeat(N)],
    ["divs after a script tag named with a vertical tab", `<script\u000b>${divs}`],
    ["divs after a textarea tag named with a no-break space", `<textarea\u00a0>${divs}`],
    ["divs after a lowercase CDATA opener", `<![cdata[${divs}`],
    ["divs after the empty comment <!-->", `<!-->${divs}-->`],
    ["divs after the empty comment <!--->", `<!--->${divs}-->`],
    ['divs after the attributes b=c= "x', `<a b=c= "x>${divs}`],
    ['divs after the attribute x==">', `<a x==">${divs}`],
    ["divs after the attribute x=='>", `<a x=='>${divs}`],
  ])("refuses %s within 50 ms of CPU (T1.9 bypass)", async (_label, body) => {
    const input = page(`${body}Kestrel`);

    const { cpuMs, error } = await timed(() => parseDocument({ kind: "html", bytes: input }));

    expect(error).toMatchObject({ ...corrupt, message: "This page is too complex to read." });
    expect(cpuMs).toBeLessThan(BYPASS_BUDGET_MS);
  });

  it("refuses a page with more than 100,000 elements quickly", async () => {
    // A heavy case (run once): counting stops at element 100,001 however long the page is, while
    // linkedom without the guard would build all 350,000 (2.8 MB, under the 3 MB parse budget).
    const wide = "<p>a</p>".repeat(350_000);

    const { cpuMs, error } = await timed(() => parseHtmlPage(wide), 3, HEAVY_BUDGET_MS);

    expect(error).toMatchObject(corrupt);
    expect(cpuMs).toBeLessThan(HEAVY_BUDGET_MS);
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

  it("reports a parser failure as an unreadable page, keeping the failure as its cause", async () => {
    const overflow = new RangeError("Maximum call stack size exceeded");
    vi.spyOn(Readability.prototype, "parse").mockImplementation(() => {
      throw overflow;
    });

    const error = await parseHtmlPage("<article><p>Kestrel</p></article>").catch(
      (failure: unknown) => failure,
    );

    expect(error).toMatchObject({ ...corrupt, message: "This page could not be read." });
    expect((error as Error).cause).toBe(overflow);
  });
});
