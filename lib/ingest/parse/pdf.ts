import { constants, inflateRawSync } from "node:zlib";

import { getDocumentProxy } from "unpdf";

import { INGEST_LIMITS } from "@/lib/config/limits";
import { LimitExceededError, ValidationError, isAppError } from "@/lib/utils/errors";

import { normalizeSeedText, tooMuchText, type ParsedDocument } from "./text";

type PdfDocument = Awaited<ReturnType<typeof getDocumentProxy>>;
/** What pdf.js streams for a page: text items carry `str`, marked-content items do not. */
interface TextChunk {
  readonly items: ReadonlyArray<{ readonly str?: string; readonly hasEOL?: boolean }>;
}

/** pdf.js VerbosityLevel.ERRORS: its warnings are not printed (they are not ours to log). */
const PDFJS_ERRORS_ONLY = 0;
const MIB = 1_048_576;

const unreadable = (): ValidationError =>
  new ValidationError("This PDF could not be read.", { reason: "corrupt_file" });
const tooComplex = (): ValidationError =>
  new ValidationError("This PDF has too many streams to read.", { reason: "corrupt_file" });
const expandsTooFar = (): ValidationError =>
  new ValidationError(
    `This PDF expands to more than ${INGEST_LIMITS.maxPdfInflatedBytes / MIB} MB.`,
    { reason: "corrupt_file" },
  );
const tooManyPages = (actual: number): LimitExceededError =>
  new LimitExceededError(
    `This PDF has more than ${INGEST_LIMITS.maxPdfPages} pages. Upload the pages you need, or paste their text.`,
    { reason: "too_many_pages", limit: "MAX_PDF_PAGES", max: INGEST_LIMITS.maxPdfPages, actual },
  );
const noTextLayer = (): ValidationError =>
  new ValidationError("This PDF has no text layer. Run OCR on it first, or paste the text.", {
    reason: "no_text",
  });

const KEYWORD = "stream";
const LF = 0x0a;
const CR = 0x0d;
/** PDF white-space characters and delimiters (ISO 32000-1 section 7.2.2): a token ends at any. */
const WHITESPACE: ReadonlySet<number> = new Set([0x00, 0x09, 0x0a, 0x0c, 0x0d, 0x20]);
const DELIMITERS: ReadonlySet<number> = new Set([...Buffer.from("()<>[]{}/%", "latin1")]);
const GREATER_THAN = 0x3e;
/** How far back from its `stream` keyword a stream's dictionary is searched for /Subtype /Image. */
const DICT_WINDOW_BYTES = 4_096;
const IMAGE_DICT = /\/Subtype\s*\/Image\b/;

/** The next CR or LF at or after `from` (or -1). Calls move forward, so each byte is read once. */
function eolFinder(buffer: Buffer): (from: number) => number {
  let lf = -2;
  let cr = -2;
  const next = (byte: number, cached: number, from: number): number =>
    cached === -1 || cached >= from ? cached : buffer.indexOf(byte, from);
  return (from) => {
    lf = next(LF, lf, from);
    cr = next(CR, cr, from);
    if (lf < 0 || cr < 0) return Math.max(lf, cr);
    return Math.min(lf, cr);
  };
}

/** Where a stream's data starts if `stream` at `at` is the keyword after a dictionary, else -1. */
function streamDataStart(buffer: Buffer, at: number, eolAfter: (from: number) => number): number {
  const before = buffer[at - 1] ?? -1;
  const after = buffer[at + KEYWORD.length] ?? -1;
  if (!(WHITESPACE.has(before) || before === GREATER_THAN)) return -1;
  if (!(WHITESPACE.has(after) || DELIMITERS.has(after))) return -1;
  // Like pdf.js, the rest of the keyword's line is skipped; CR LF counts as one line end.
  const eol = eolAfter(at + KEYWORD.length);
  if (eol < 0) return -1;
  return buffer[eol] === CR && buffer[eol + 1] === LF ? eol + 2 : eol + 1;
}

/** A zlib header pdf.js accepts for FlateDecode: deflate, window ≤ 32 KB, no preset dictionary. */
function isZlibHeader(cmf: number | undefined, flg: number | undefined): boolean {
  if (cmf === undefined || flg === undefined) return false;
  return (cmf & 0x0f) === 8 && cmf >> 4 <= 7 && (cmf * 256 + flg) % 31 === 0 && (flg & 0x20) === 0;
}

/** Whether the stream's dictionary declares an image: text extraction never decodes those. */
function isImage(buffer: Buffer, at: number): boolean {
  const window = buffer.subarray(Math.max(0, at - DICT_WINDOW_BYTES), at);
  const dict = window.toString("latin1", Math.max(0, window.lastIndexOf("obj")));
  return IMAGE_DICT.test(dict);
}

const isOutputCap = (error: unknown): boolean =>
  error instanceof RangeError && (error as NodeJS.ErrnoException).code === "ERR_BUFFER_TOO_LARGE";

/**
 * The bytes a FlateDecode stream inflates to, as pdf.js inflates it (zlib header skipped, checksum
 * ignored, a missing end tolerated); more than `remaining` stops early. Data zlib rejects counts 0.
 */
function inflatedSize(data: Uint8Array, remaining: number): number {
  try {
    const options = {
      maxOutputLength: Math.max(remaining, 1),
      finishFlush: constants.Z_SYNC_FLUSH,
    };
    return inflateRawSync(data.subarray(2), options).length;
  } catch (error) {
    return isOutputCap(error) ? remaining + 1 : 0;
  }
}

/** Every stream of the file: its keyword's offset and where its data starts. */
function findStreams(buffer: Buffer): { readonly at: number; readonly start: number }[] {
  const eolAfter = eolFinder(buffer);
  const streams: { at: number; start: number }[] = [];
  for (let at = buffer.indexOf(KEYWORD); at >= 0; at = buffer.indexOf(KEYWORD, at + 1)) {
    const start = streamDataStart(buffer, at, eolAfter);
    if (start < 0) continue;
    if (streams.length === INGEST_LIMITS.maxPdfStreams) throw tooComplex();
    streams.push({ at, start });
  }
  return streams;
}

/**
 * The decoded-stream budget (ARCHITECTURE.md section 10.3). pdf.js decodes a content stream whole and
 * synchronously, so a few KB of FlateDecode can expand to gigabytes before any text appears. Before
 * pdf.js sees the file, the streams are counted (at most 4,000), then every FlateDecode stream text
 * extraction may decode (images never are) is inflated natively against one shared budget.
 */
function assertStreamsWithinBudget(bytes: Uint8Array): void {
  const buffer = Buffer.from(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const budget = INGEST_LIMITS.maxPdfInflatedBytes;
  let used = 0;
  for (const { at, start } of findStreams(buffer)) {
    if (!isZlibHeader(buffer[start], buffer[start + 1]) || isImage(buffer, at)) continue;
    used += inflatedSize(buffer.subarray(start), budget - used);
    if (used > budget) throw expandsTooFar();
  }
}

/** Characters other than white space: normalisation can only shrink the rest of the text. */
const visibleLength = (text: string): number => text.replace(/\s+/g, "").length;

/** One page's text as unpdf joins it (`hasEOL` ends a line); stops once `remaining` is passed. */
async function pageText(
  pdf: PdfDocument,
  pageNumber: number,
  limit: { readonly remaining: number; readonly max: number },
): Promise<{ readonly text: string; readonly visible: number }> {
  const page = await pdf.getPage(pageNumber);
  const reader = (page.streamTextContent() as ReadableStream<TextChunk>).getReader();
  const parts: string[] = [];
  let visible = 0;
  for (let chunk = await reader.read(); !chunk.done; chunk = await reader.read()) {
    for (const item of chunk.value.items) {
      if (item.str === undefined) continue;
      parts.push(item.hasEOL ? `${item.str}\n` : item.str);
      visible += visibleLength(item.str);
    }
    if (visible > limit.remaining) {
      const refusal = tooMuchText(limit.max);
      await stopExtraction(reader, refusal);
      throw refusal;
    }
  }
  return { text: parts.join(""), visible };
}

/**
 * Stops pdf.js mid-page. Its evaluator stops only when a cancel rejects the back-pressure promise it
 * is waiting on; a cancel that arrives while it runs is ignored and the page is read to its end. The
 * evaluator resumes through microtasks only, so once it has filled its window it waits, and a
 * macrotask turn cannot come sooner: stop reading, let one turn pass, then cancel (with an Error
 * reason, which pdf.js requires).
 */
async function stopExtraction(
  reader: ReadableStreamDefaultReader<TextChunk>,
  reason: Error,
): Promise<void> {
  await new Promise<void>((resolve) => setImmediate(resolve));
  await reader.cancel(reason);
}

/** unpdf's merge (extractText with mergePages): pages joined by a line break, blank runs collapsed. */
const mergePages = (pages: readonly string[]): string =>
  pages
    .join("\n")
    .replace(/[^\S\n]+/g, " ")
    .replace(/ ?\n ?/g, "\n")
    .replace(/\n{3,}/g, "\n\n");

/** Every page's text, in order, refusing more than 200 pages or more than `maxChars` of text. */
async function extractText(pdf: PdfDocument, maxChars: number): Promise<string> {
  if (pdf.numPages > INGEST_LIMITS.maxPdfPages) throw tooManyPages(pdf.numPages);
  const pages: string[] = [];
  let visible = 0;
  for (let n = 1; n <= pdf.numPages; n += 1) {
    const page = await pageText(pdf, n, { remaining: maxChars - visible, max: maxChars });
    pages.push(page.text);
    visible += page.visible;
  }
  return mergePages(pages);
}

/**
 * Text-layer PDFs only (unpdf, PDF.js serverless build); a scanned PDF gets the OCR hint. Bounded by
 * the stream budget, 200 pages and `maxChars` of text (ARCHITECTURE.md section 10.3).
 */
export async function parsePdf(bytes: Uint8Array, maxChars: number): Promise<ParsedDocument> {
  assertStreamsWithinBudget(bytes);
  const pdf = await getDocumentProxy(new Uint8Array(bytes), {
    verbosity: PDFJS_ERRORS_ONLY,
  }).catch(() => {
    throw unreadable();
  });
  let text: string;
  try {
    text = normalizeSeedText(await extractText(pdf, maxChars));
  } catch (error) {
    throw isAppError(error) ? error : unreadable();
  } finally {
    await pdf.loadingTask.destroy();
  }
  if (text === "") throw noTextLayer();
  return { title: null, text, warnings: [] };
}
