/**
 * Hostile ingest inputs (T1.8): inputs built to make a parser slow or to exhaust memory. Tests assert
 * that each is refused, or handled, within a time bound instead of hanging.
 */
import { deflateRawSync, deflateSync } from "node:zlib";

import {
  assemblePdf,
  buildDocx,
  buildPdfPages,
  concat,
  docxFiles,
  endOfCentralDirectory,
  textContent,
  zipRecords,
  type PdfObject,
  type ZipFile,
} from "./build";

/** The largest upload: hostile inputs are built at this size. */
export const FOUR_MB = 4 * 1024 * 1024;
export const MIB = 1024 * 1024;

/** The CPU time every hostile input must be handled within, in milliseconds. */
export const HOSTILE_BUDGET_MS = 500;
/** The CPU budget of a page refused for its nesting: the counting parser stops at level 101. */
export const BYPASS_BUDGET_MS = 50;
/**
 * The CPU budget of a heavy hostile case, run once: a parser library does real work before the
 * guard can stop it (JSZip inflating up to the 10 MB budget, pdf.js loading a document and font).
 */
export const HEAVY_BUDGET_MS = 1_000;

export interface Timed<T> {
  /** Wall-clock time: what a user waits, inflated by whatever else the machine is running. */
  readonly ms: number;
  /** CPU time of this process (user + system): the parser's own work, which load barely changes. */
  readonly cpuMs: number;
  readonly value?: T;
  readonly error?: unknown;
}

const MICROSECONDS_PER_MS = 1_000;

async function once<T>(fn: () => T | Promise<T>): Promise<Timed<T>> {
  const started = performance.now();
  const cpu = process.cpuUsage();
  const outcome = await Promise.resolve()
    .then(fn)
    .then(
      (value) => ({ value }),
      (error: unknown) => ({ error }),
    );
  const used = process.cpuUsage(cpu);
  const cpuMs = (used.user + used.system) / MICROSECONDS_PER_MS;
  return { ms: performance.now() - started, cpuMs, ...outcome };
}

/**
 * Runs `fn` `runs` times and reports the run that used the least CPU, with its value or error (a
 * rejection is not rethrown). Test files run in parallel with each other (and other suites may share
 * the machine), so hostile-input bounds are asserted on CPU time, not wall-clock time: a super-linear
 * parser burns its CPU on every run and still misses the bound. Heavy cases pass `goodEnoughMs` (their
 * budget) so a run under the bound stops early and only a slow, possibly starved run is repeated.
 */
export async function timed<T>(
  fn: () => T | Promise<T>,
  runs = 3,
  goodEnoughMs = Number.NEGATIVE_INFINITY,
): Promise<Timed<T>> {
  let fastest = await once(fn);
  for (let run = 1; run < runs && fastest.cpuMs >= goodEnoughMs; run += 1) {
    const next = await once(fn);
    if (next.cpuMs < fastest.cpuMs) fastest = next;
  }
  return fastest;
}

/** What the directory claims each bomb entry inflates to. */
const DECLARED_BYTES = 1_024;

/** `count` bytes of one letter: compresses to almost nothing, inflates to `count`. */
const filler = (count: number): Uint8Array => new Uint8Array(count).fill(0x61);

/** A deflated Word file whose document inflates to `inflatedBytes` while the directory says 1 KB. */
export function zipBombDocx(inflatedBytes: number): Uint8Array {
  const document = "word/document.xml";
  return buildDocx(
    ["x"],
    { [document]: filler(inflatedBytes) },
    { [document]: DECLARED_BYTES },
    { deflate: true },
  );
}

/** A deflated Word file with `parts` media entries of `partBytes` each, every one declared as 1 KB. */
export function spreadBombDocx(parts: number, partBytes: number): Uint8Array {
  const names = Array.from({ length: parts }, (_, i) => `word/media/part${i}.bin`);
  return buildDocx(
    ["x"],
    Object.fromEntries(names.map((name) => [name, filler(partBytes)])),
    Object.fromEntries(names.map((name) => [name, DECLARED_BYTES])),
    { deflate: true },
  );
}

/**
 * A Word file whose central directory holds a 4th record its end record does not count. A reader
 * that trusts the count sees a small document; JSZip, mammoth's reader, reads every consecutive
 * record, and the last word/document.xml, a bomb, wins.
 */
export function hiddenRecordDocx(inflatedBytes: number): Uint8Array {
  const files: ZipFile[] = [
    ...docxFiles(["Kestrel"]),
    ["word/document.xml", filler(inflatedBytes)],
  ];
  const parts = zipRecords(files, {}, { deflate: true });
  const locals = concat(parts.map((p) => p.local));
  const directory = concat(parts.map((p) => p.central));
  const end = endOfCentralDirectory(parts.length - 1, directory.length, locals.length);
  return concat([locals, directory, end]);
}

/**
 * A Word file whose end record points at a benign decoy directory, with the real one between the
 * decoy and the end record. JSZip takes the gap for prepended data, shifts every offset by it and
 * reads the real directory, whose document is a bomb.
 */
export function decoyDirectoryDocx(inflatedBytes: number): Uint8Array {
  const benign = zipRecords(docxFiles(["Kestrel"]), {}, { deflate: true });
  const benignLocals = concat(benign.map((p) => p.local));
  const decoy = concat(benign.map((p) => p.central));
  const bombFiles = docxFiles(["x"], { "word/document.xml": filler(inflatedBytes) });
  // The real records point at the bomb's local records minus the shift JSZip adds back.
  const bomb = zipRecords(bombFiles, {}, { deflate: true }, benignLocals.length - decoy.length);
  const bombLocals = concat(bomb.map((p) => p.local));
  const real = concat(bomb.map((p) => p.central));
  const decoyAt = benignLocals.length + bombLocals.length;
  const end = endOfCentralDirectory(bomb.length, real.length, decoyAt);
  return concat([benignLocals, bombLocals, decoy, real, end]);
}

/** A Word file with two entries named word/document.xml (JSZip keeps the last). */
export function duplicateNameDocx(): Uint8Array {
  const files: ZipFile[] = [...docxFiles(["Kestrel"]), ...docxFiles(["Apex"]).slice(2)];
  const parts = zipRecords(files);
  const locals = concat(parts.map((p) => p.local));
  const directory = concat(parts.map((p) => p.central));
  return concat([
    locals,
    directory,
    endOfCentralDirectory(parts.length, directory.length, locals.length),
  ]);
}

/** A Word file padded with `count` empty media entries. */
export function manyEntriesDocx(count: number): Uint8Array {
  const media = Array.from({ length: count }, (_, i) => [`word/media/e${i}.bin`, ""] as const);
  return buildDocx(["Kestrel"], Object.fromEntries(media));
}

const flate = (data: Uint8Array | string): Uint8Array =>
  new Uint8Array(deflateSync(typeof data === "string" ? new TextEncoder().encode(data) : data));

/** A one-page PDF whose FlateDecode content stream is `content`; `extra` objects start at number 5. */
function onePagePdf(
  content: Uint8Array,
  extra: readonly PdfObject[] = [],
  xobjects = "",
): Uint8Array {
  return assemblePdf([
    "<< /Type /Catalog /Pages 2 0 R >>",
    "<< /Type /Pages /Kids [3 0 R] /Count 1 >>",
    `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Contents 4 0 R /Resources << /Font << /F1 ${5 + extra.length} 0 R >>${xobjects} >> >>`,
    { dict: "/Filter /FlateDecode", data: flate(content) },
    ...extra,
    "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>",
  ]);
}

/** A PDF whose content stream is `inflatedBytes` of spaces: a few KB that pdf.js would decode whole. */
export const streamBombPdf = (inflatedBytes: number): Uint8Array =>
  onePagePdf(new Uint8Array(inflatedBytes).fill(0x20));

/** A one-page PDF whose content stream has exactly this dictionary (besides /Length) and data. */
export function contentStreamPdf(dict: string, data: Uint8Array): Uint8Array {
  return assemblePdf([
    "<< /Type /Catalog /Pages 2 0 R >>",
    "<< /Type /Pages /Kids [3 0 R] /Count 1 >>",
    "<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Contents 4 0 R /Resources << /Font << /F1 5 0 R >> >> >>",
    { dict, data },
    "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>",
    "[/ASCIIHexDecode /FlateDecode]",
  ]);
}

/**
 * A stream bomb whose zlib header announces a 64 KB window (CINFO 8): pdf.js does not check the
 * window size, so it decodes the stream.
 */
export function wideWindowBombPdf(inflatedBytes: number): Uint8Array {
  const header = new Uint8Array([0x88, 0x1c]);
  const data = concat([
    header,
    new Uint8Array(deflateRawSync(new Uint8Array(inflatedBytes).fill(0x20))),
  ]);
  return contentStreamPdf("/Filter /FlateDecode", data);
}

/** A content stream whose single FlateDecode yields more zlib data (a hidden second layer). */
export const nestedFlatePdf = (inflatedBytes: number): Uint8Array =>
  contentStreamPdf("/Filter /FlateDecode", flate(flate(new Uint8Array(inflatedBytes).fill(0x20))));

/** A PDF showing `text` with an unused FlateDecode image that inflates to `inflatedBytes`. */
export function imageBombPdf(text: string, inflatedBytes: number): Uint8Array {
  const width = 8_192;
  const image = {
    dict: `/Type /XObject /Subtype /Image /Width ${width} /Height ${inflatedBytes / width} /ColorSpace /DeviceGray /BitsPerComponent 8 /Filter /FlateDecode`,
    data: flate(new Uint8Array(inflatedBytes)),
  };
  return onePagePdf(textContent([text]), [image], " /XObject << /Im1 5 0 R >>");
}

/**
 * A PDF of `items` short text items shown on the page (each at the same spot). Short items keep
 * pdf.js's first 100-item window, all a capped extraction reads, cheap; reading every item is not.
 */
export function textFloodPdf(items: number): Uint8Array {
  const show = "1 0 0 1 72 700 Tm (Apex) Tj\n".repeat(items);
  return onePagePdf(new TextEncoder().encode(`BT /F1 12 Tf\n${show}ET`));
}

/** A pdf.js text stream of `items` empty end-of-line items: text that normalises to nothing. */
export function blankItemStream(
  items: number,
  perChunk = 100,
): ReadableStream<{ items: object[] }> {
  let sent = 0;
  return new ReadableStream({
    pull(controller) {
      if (sent >= items) return controller.close();
      const count = Math.min(perChunk, items - sent);
      sent += count;
      controller.enqueue({
        items: Array.from({ length: count }, () => ({ str: "", hasEOL: true })),
      });
    },
  });
}

/** A PDF carrying `count` tiny unused FlateDecode streams besides its content. */
export const manyStreamsPdf = (count: number): Uint8Array =>
  onePagePdf(
    textContent(["Kestrel"]),
    Array.from({ length: count }, () => ({ dict: "/Filter /FlateDecode", data: flate("BT ET") })),
  );

/** A PDF of `count` pages with one short line each. */
export const manyPagesPdf = (count: number): Uint8Array =>
  buildPdfPages(Array.from({ length: count }, (_, i) => [`Page ${i + 1}`]));

/** Byte offset of the `index`-th central directory header of a ZIP built by `buildZip`. */
export function centralHeaderOffset(zip: Uint8Array, index: number): number {
  const view = new DataView(zip.buffer, zip.byteOffset, zip.byteLength);
  let offset = view.getUint32(zip.length - 22 + 16, true);
  for (let i = 0; i < index; i += 1) {
    const variable =
      view.getUint16(offset + 28, true) +
      view.getUint16(offset + 30, true) +
      view.getUint16(offset + 32, true);
    offset += 46 + variable;
  }
  return offset;
}

/** A copy of `zip` with one little-endian field of a central directory header overwritten. */
export function patchCentral(
  zip: Uint8Array,
  entry: number,
  field: { readonly at: number; readonly bytes: 2 | 4; readonly value: number },
): Uint8Array {
  const copy = zip.slice();
  const view = new DataView(copy.buffer);
  const offset = centralHeaderOffset(copy, entry) + field.at;
  if (field.bytes === 2) view.setUint16(offset, field.value, true);
  else view.setUint32(offset, field.value, true);
  return copy;
}
