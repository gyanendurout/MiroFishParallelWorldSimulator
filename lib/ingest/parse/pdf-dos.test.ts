import { deflateSync } from "node:zlib";

import { getDocumentProxy } from "unpdf";
import { describe, expect, it } from "vitest";

import { assemblePdf, bytes } from "@/tests/fixtures/ingest/build";
import { encryptedPdf } from "@/tests/fixtures/ingest/encrypted";
import {
  HEAVY_BUDGET_MS,
  HOSTILE_BUDGET_MS,
  MIB,
  contentStreamPdf,
  timed,
} from "@/tests/fixtures/ingest/hostile";

import { parseDocument } from "./index";

const corrupt = { code: "VALIDATION", details: { reason: "corrupt_file" } };
const flate = (data: Uint8Array | Buffer): Buffer => deflateSync(data);
const spaces = (count: number): Buffer => Buffer.alloc(count, 0x20);
/** A content stream that inflates to more zlib data: a hidden second layer. */
const layered = (): Buffer => flate(flate(spaces(16 * MIB)));
const parse = (pdf: Uint8Array) => parseDocument({ kind: "pdf", bytes: pdf });

// CPU budgets are asserted on a loaded machine: a starved run is retried, a super-linear parser fails every run.
const TIMING_RETRY = { retry: 2 } as const;

describe("encrypted PDFs are refused before pdf.js decodes a stream (T1.10)", TIMING_RETRY, () => {
  it("builds a fixture pdf.js really opens with the empty password", async () => {
    const pdf = await getDocumentProxy(new Uint8Array(encryptedPdf(["Kestrel Apex"])));
    const page = await pdf.getPage(1);
    const content = await page.getTextContent();
    await pdf.loadingTask.destroy();

    expect(content.items.map((item) => ("str" in item ? item.str : "")).join("")).toBe(
      "Kestrel Apex",
    );
  });

  it.each([
    ["an /Encrypt entry in the trailer", "/Encrypt"],
    ["an /Encrypt entry spelled with name escapes", "/#45ncr#79pt"],
  ])("refuses a PDF with %s", async (_label, key) => {
    const { cpuMs, error } = await timed(() => parse(encryptedPdf(["Kestrel Apex"], key)));

    expect(error).toMatchObject({ ...corrupt, message: "Encrypted PDFs are not supported." });
    expect(cpuMs).toBeLessThan(HOSTILE_BUDGET_MS);
  });

  it("refuses an /Encrypt entry in a cross-reference stream dictionary", async () => {
    const xrefStream = contentStreamPdf(
      "/Type /XRef /Encrypt 6 0 R /Filter /FlateDecode",
      flate(spaces(8)),
    );

    await expect(parse(xrefStream)).rejects.toMatchObject({
      ...corrupt,
      message: "Encrypted PDFs are not supported.",
    });
  });
});

describe("a stream's own dictionary is located structurally (T1.10)", TIMING_RETRY, () => {
  const long = "a".repeat(5_000);

  it.each([
    [
      "an 'obj' inside a string before the filter array",
      "/Filter[/FlateDecode/FlateDecode]/X(obj)/Subtype/Image",
    ],
    [
      "the same with a 5,000-character padding string",
      `/Filter[/FlateDecode/FlateDecode]/X(${long}obj)/Subtype/Image`,
    ],
    [
      "a fake object header and dictionary inside a string",
      "/X(7 0 obj << /Subtype /Image >> )/Filter[/FlateDecode/FlateDecode]",
    ],
    [
      "a ')' closing a string early inside the filter array",
      "/Filter[/FlateDecode(\\)])/FlateDecode]",
    ],
    ["a '>>' inside a comment", "/Filter[/FlateDecode %>>\n/FlateDecode]"],
    ["a '>>' inside a hex string", "/Z<3e3e>/Filter[/FlateDecode/FlateDecode]"],
    ["a filter key spelled with name escapes", "/F#69lter[/FlateDecode/FlateDecode]"],
    ["a nested filter array", "/Filter[[/FlateDecode]/FlateDecode]"],
    ["a duplicate filter key", "/Filter/FlateDecode/Filter[/FlateDecode/FlateDecode]"],
  ])("refuses a stacked filter hidden by %s", async (_label, dict) => {
    const { cpuMs, error } = await timed(() =>
      parse(contentStreamPdf(dict, flate(flate(spaces(1_024))))),
    );

    expect(error).toMatchObject(corrupt);
    expect(cpuMs).toBeLessThan(HOSTILE_BUDGET_MS);
  });

  it("refuses a dictionary longer than the window read back from its stream keyword", async () => {
    const padded = contentStreamPdf(`/Filter/FlateDecode/X(${long})`, flate(spaces(1_024)));

    await expect(parse(padded)).rejects.toMatchObject(corrupt);
  });

  it("refuses the same hidden layer in an image stream", async () => {
    const image = contentStreamPdf("/Subtype/Image/Filter/FlateDecode", layered());

    const { cpuMs, error } = await timed(() => parse(image), 3, HEAVY_BUDGET_MS);

    expect(error).toMatchObject(corrupt);
    expect(cpuMs).toBeLessThan(HEAVY_BUDGET_MS);
  });

  it("does not take a /Subtype /Image outside the top level of the dictionary for a declaration", async () => {
    const mislabelled = contentStreamPdf("/X[/Subtype/Image]/Filter/LZWDecode", bytes("data"));

    await expect(parse(mislabelled)).rejects.toMatchObject(corrupt);
  });

  it("still reads a PDF whose dictionaries hold strings, comments and nested dictionaries", async () => {
    const text = contentStreamPdf(
      "/Filter/FlateDecode/Y(a (nested) \\) paren)/W<</K[1 2]>>%note\n",
      flate(spaces(8)),
    );

    // The page has no text: the guard let it through to pdf.js, which found nothing to read.
    await expect(parse(text)).rejects.toMatchObject({ details: { reason: "no_text" } });
  });
});

describe("the dictionary scan itself is bounded and fails closed (T1.10)", TIMING_RETRY, () => {
  it("refuses a dictionary nested deeper than the reader follows", async () => {
    const nested = `/X${"<<".repeat(40)}${">>".repeat(40)}/Filter/FlateDecode`;

    await expect(parse(contentStreamPdf(nested, flate(spaces(8))))).rejects.toMatchObject(corrupt);
  });

  it("refuses a filter chain hiding behind a flood of fake object headers", async () => {
    const dict = `/X(${"9 0 obj ".repeat(40)})/Filter[/FlateDecode/FlateDecode]`;

    await expect(parse(contentStreamPdf(dict, flate(flate(spaces(8)))))).rejects.toMatchObject(
      corrupt,
    );
  });

  it("refuses a stream whose object header has digits no reader accepts", async () => {
    const pdf = new TextDecoder("latin1").decode(
      contentStreamPdf("/Filter/FlateDecode", flate(spaces(8))),
    );

    await expect(parse(bytes(pdf.replace("4 0 obj", "44444444444 0 obj")))).rejects.toMatchObject(
      corrupt,
    );
  });

  it("scans 900 dictionaries of 4 KB full of fake headers within a second of CPU", async () => {
    const padded = `/Filter/FlateDecode/X(${"1 0 obj ".repeat(480)})`;
    const streams = Array.from({ length: 900 }, () => ({ dict: padded, data: flate(spaces(8)) }));
    const pdf = assemblePdf([
      "<< /Type /Catalog /Pages 2 0 R >>",
      "<< /Type /Pages /Kids [] /Count 0 >>",
      ...streams,
    ]);

    const { cpuMs } = await timed(() => parse(pdf), 3, HEAVY_BUDGET_MS);

    expect(cpuMs).toBeLessThan(HEAVY_BUDGET_MS);
  });
});

describe("LZW and RunLength streams are refused on content streams (T1.10)", TIMING_RETRY, () => {
  it.each([
    ["LZWDecode", "/Filter/LZWDecode"],
    ["RunLengthDecode", "/Filter/RunLengthDecode"],
    ["LZWDecode in an array", "/Filter[/LZWDecode]"],
    ["LZWDecode spelled with name escapes", "/Filter/LZW#44ecode"],
  ])("refuses a stream with the %s filter", async (_label, dict) => {
    const { cpuMs, error } = await timed(() =>
      parse(contentStreamPdf(dict, bytes("\u0080\u000b`P"))),
    );

    expect(error).toMatchObject(corrupt);
    expect(cpuMs).toBeLessThan(HOSTILE_BUDGET_MS);
  });
});
