/**
 * Hostile ingest inputs (T1.8): inputs built to make a parser slow or to exhaust memory. Tests assert
 * that each is refused, or handled, within a time bound instead of hanging.
 */
import { deflateSync } from "node:zlib";

import { assemblePdf, buildDocx, buildPdfPages, textContent, type PdfObject } from "./build";

/** The largest upload: hostile inputs are built at this size. */
export const FOUR_MB = 4 * 1024 * 1024;
export const MIB = 1024 * 1024;

/** The CPU time every hostile input must be handled within, in milliseconds. */
export const HOSTILE_BUDGET_MS = 500;
/**
 * The CPU budget of a PDF whose text extraction must stop early: pdf.js loads the document and its
 * standard font, and fills its 100-item text window, before the first characters arrive (300 to 450
 * ms of CPU on an idle machine, up to four times that while every test file runs in parallel).
 * Extracting the whole 16 MB flood, the failure this guards against, takes about 10 s of CPU.
 */
export const PDF_TEXT_BUDGET_MS = 3_000;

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
 * parser burns its CPU on every run and still misses the bound.
 */
export async function timed<T>(fn: () => T | Promise<T>, runs = 3): Promise<Timed<T>> {
  let fastest = await once(fn);
  for (let run = 1; run < runs; run += 1) {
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

/** A PDF showing `text` with an unused FlateDecode image that inflates to `inflatedBytes`. */
export function imageBombPdf(text: string, inflatedBytes: number): Uint8Array {
  const width = 8_192;
  const image = {
    dict: `/Type /XObject /Subtype /Image /Width ${width} /Height ${inflatedBytes / width} /ColorSpace /DeviceGray /BitsPerComponent 8 /Filter /FlateDecode`,
    data: flate(new Uint8Array(inflatedBytes)),
  };
  return onePagePdf(textContent([text]), [image], " /XObject << /Im1 5 0 R >>");
}

/** A PDF of `chars` characters of text shown on the page (each line placed at the same spot). */
export function textFloodPdf(chars: number): Uint8Array {
  const line = "The Apex paddle costs $249 and ships in March to every club.";
  const show = `1 0 0 1 72 700 Tm (${line}) Tj\n`.repeat(Math.ceil(chars / line.length));
  return onePagePdf(new TextEncoder().encode(`BT /F1 12 Tf\n${show}ET`));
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
