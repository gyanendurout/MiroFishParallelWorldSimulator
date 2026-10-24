import { constants, inflateRawSync } from "node:zlib";

import { getDocumentProxy } from "unpdf";

import { INGEST_LIMITS } from "@/lib/config/limits";
import { LimitExceededError, ValidationError, isAppError } from "@/lib/utils/errors";

import {
  locateStreamDict,
  mayFollowDictionary,
  valuesOf,
  type PdfDict,
  type PdfValue,
} from "./pdf-dict";
import { normalizeSeedText, tooMuchText, type ParsedDocument } from "./text";

type PdfDocument = Awaited<ReturnType<typeof getDocumentProxy>>;
/** What pdf.js streams for a page: text items carry `str`, marked-content items do not. */
interface TextChunk {
  readonly items: ReadonlyArray<{ readonly str?: string; readonly hasEOL?: boolean }>;
}

/** pdf.js VerbosityLevel.ERRORS: its warnings are not printed (they are not ours to log). */
const PDFJS_ERRORS_ONLY = 0;
const MIB = 1_048_576;
/**
 * The raw text pdf.js may hand over, as a multiple of the character cap: every character, white
 * space included, plus one per item, so a flood of blank items is bounded too.
 */
const RAW_TEXT_FACTOR = 2;

const corrupt = (message: string, cause?: unknown): ValidationError =>
  new ValidationError(
    message,
    { reason: "corrupt_file" },
    cause === undefined ? undefined : { cause },
  );
const unreadable = (cause?: unknown): ValidationError =>
  corrupt("This PDF could not be read.", cause);
const tooComplex = (): ValidationError => corrupt("This PDF has too many streams to read.");
const hiddenLayers = (): ValidationError =>
  corrupt("This PDF stacks stream filters, which cannot be checked safely.");
const encrypted = (): ValidationError => corrupt("Encrypted PDFs are not supported.");
const unreadableDictionary = (): ValidationError =>
  corrupt("This PDF has a stream whose dictionary cannot be read safely.");
const unmeasurableFilter = (): ValidationError =>
  corrupt("This PDF uses a stream filter that cannot be checked safely.");
const expandsTooFar = (budget: number): ValidationError =>
  corrupt(`This PDF expands to more than ${budget / MIB} MB.`);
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
/** Filters whose output cannot be measured natively here (they expand without a ceiling). */
const UNMEASURED_FILTERS: ReadonlySet<string> = new Set([
  "LZWDecode",
  "LZW",
  "RunLengthDecode",
  "RL",
]);
/** A name `/Encrypt`, also as pdf.js reads it when written with #xx escapes (ISO 32000-1 7.3.5). */
const ENCRYPT_ENTRY =
  /\/(?:E|#45)(?:n|#6[eE])(?:c|#63)(?:r|#72)(?:y|#79)(?:p|#70)(?:t|#74)(?![^\0\t\n\f\r ()<>[\]{}/%])/;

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

/** A zlib header pdf.js inflates: method deflate, no preset dictionary (it ignores the window size). */
function isZlibHeader(cmf: number | undefined, flg: number | undefined): boolean {
  if (cmf === undefined || flg === undefined) return false;
  return (cmf & 0x0f) === 8 && (cmf * 256 + flg) % 31 === 0 && (flg & 0x20) === 0;
}

/** The filter names of a dictionary; a chain, or a filter by reference or of an odd shape, is refused. */
function filterNames(dict: PdfDict): readonly string[] {
  return valuesOf(dict, "Filter").flatMap((value: PdfValue): string[] => {
    if (value.type === "name") return [value.name];
    if (value.type !== "array") throw hiddenLayers();
    const names = value.items.flatMap((item) => (item.type === "name" ? [item.name] : []));
    if (names.length !== value.items.length || names.length > 1) throw hiddenLayers();
    return names;
  });
}

/** True for a dictionary that declares `/Subtype /Image` at its top level. */
const declaresImage = (dict: PdfDict): boolean =>
  valuesOf(dict, "Subtype").some((value) => value.type === "name" && value.name === "Image");

/** Refuses what cannot be measured (filter chains, LZW and RunLength on content); the stream's kind. */
function checkDictionary(dict: PdfDict): "image" | "content" {
  const names = filterNames(dict);
  if (names.length > 1) throw hiddenLayers();
  const kind = declaresImage(dict) ? "image" : "content";
  if (kind === "content" && names.some((name) => UNMEASURED_FILTERS.has(name)))
    throw unmeasurableFilter();
  return kind;
}

/** The kind of the stream whose keyword is at `at`, or null for a keyword that opens no stream. */
function streamKind(buffer: Buffer, at: number): "image" | "content" | null {
  const dict = locateStreamDict(buffer, at);
  if (dict !== null) return checkDictionary(dict);
  if (mayFollowDictionary(buffer, at)) throw unreadableDictionary();
  return null;
}

/** Refuses any file that names /Encrypt (trailer or cross-reference stream): its streams are not measurable. */
function assertNotEncrypted(bytes: Uint8Array): void {
  const text = Buffer.from(bytes.buffer, bytes.byteOffset, bytes.byteLength).toString("latin1");
  if (ENCRYPT_ENTRY.test(text)) throw encrypted();
}

const isOutputCap = (error: unknown): boolean =>
  error instanceof RangeError && (error as NodeJS.ErrnoException).code === "ERR_BUFFER_TOO_LARGE";

/**
 * A FlateDecode stream inflated as pdf.js inflates it (zlib header skipped, checksum ignored, a
 * missing end tolerated), or null past `remaining` bytes. Data zlib rejects is `corrupt_file`: what
 * the guard cannot measure, it cannot vouch for.
 */
function inflate(data: Uint8Array, remaining: number): Buffer | null {
  try {
    const options = {
      maxOutputLength: Math.max(remaining, 1),
      finishFlush: constants.Z_SYNC_FLUSH,
    };
    return inflateRawSync(data.subarray(2), options);
  } catch (error) {
    if (isOutputCap(error)) return null;
    throw unreadable(error);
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
 * pdf.js sees the file: at most 4,000 streams; no filter chain and no filter by reference; every
 * FlateDecode stream inflated natively against one shared budget, 64 MB for content, fonts and the
 * like and 128 MB for streams declared as images (a declaration exempts nothing); and a stream that
 * is not an image may not inflate to more zlib data.
 */
function assertStreamsWithinBudget(bytes: Uint8Array): void {
  const buffer = Buffer.from(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const used = { content: 0, image: 0 };
  for (const { at, start } of findStreams(buffer)) {
    if (start >= buffer.length) continue; // a keyword with no data after it holds nothing to inflate
    const kind = streamKind(buffer, at);
    if (kind === null || !isZlibHeader(buffer[start], buffer[start + 1])) continue;
    const budget =
      kind === "image" ? INGEST_LIMITS.maxPdfImageInflatedBytes : INGEST_LIMITS.maxPdfInflatedBytes;
    const output = inflate(buffer.subarray(start), budget - used[kind]);
    if (output === null || used[kind] + output.length > budget) throw expandsTooFar(budget);
    // No stream legitimately inflates to more zlib data: a hidden layer (an image whose first two
    // pixels happen to spell a zlib header is refused with it).
    if (isZlibHeader(output[0], output[1])) throw hiddenLayers();
    used[kind] += output.length;
  }
}

/** Characters other than white space: normalisation can only shrink the rest of the text. */
const visibleLength = (text: string): number => text.replace(/\s+/g, "").length;

/** What a page may still add: visible characters, raw characters (and items), and the cap shown. */
interface TextRoom {
  readonly visible: number;
  readonly raw: number;
  readonly max: number;
}

/** One page's text as unpdf joins it (`hasEOL` ends a line); stops once its room is used up. */
async function pageText(
  pdf: PdfDocument,
  pageNumber: number,
  room: TextRoom,
): Promise<{ readonly text: string; readonly visible: number; readonly raw: number }> {
  const page = await pdf.getPage(pageNumber);
  const reader = (page.streamTextContent() as ReadableStream<TextChunk>).getReader();
  const parts: string[] = [];
  let visible = 0;
  let raw = 0;
  for (let chunk = await reader.read(); !chunk.done; chunk = await reader.read()) {
    for (const item of chunk.value.items) {
      if (item.str === undefined) continue;
      parts.push(item.hasEOL ? `${item.str}\n` : item.str);
      visible += visibleLength(item.str);
      raw += item.str.length + 1;
    }
    if (visible > room.visible || raw > room.raw) {
      const refusal = tooMuchText(room.max);
      await stopExtraction(reader, refusal);
      throw refusal;
    }
  }
  return { text: parts.join(""), visible, raw };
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
  let raw = 0;
  for (let n = 1; n <= pdf.numPages; n += 1) {
    const room = {
      visible: maxChars - visible,
      raw: maxChars * RAW_TEXT_FACTOR - raw,
      max: maxChars,
    };
    const page = await pageText(pdf, n, room);
    pages.push(page.text);
    visible += page.visible;
    raw += page.raw;
  }
  return mergePages(pages);
}

/**
 * Text-layer PDFs only (unpdf, PDF.js serverless build); a scanned PDF gets the OCR hint. Bounded by
 * the stream budget, 200 pages and `maxChars` of text (ARCHITECTURE.md section 10.3).
 */
export async function parsePdf(bytes: Uint8Array, maxChars: number): Promise<ParsedDocument> {
  assertNotEncrypted(bytes);
  assertStreamsWithinBudget(bytes);
  const pdf = await getDocumentProxy(new Uint8Array(bytes), {
    verbosity: PDFJS_ERRORS_ONLY,
  }).catch((error: unknown) => {
    throw unreadable(error);
  });
  let text: string;
  try {
    text = normalizeSeedText(await extractText(pdf, maxChars));
  } catch (error) {
    throw isAppError(error) ? error : unreadable(error);
  } finally {
    await pdf.loadingTask.destroy();
  }
  if (text === "") throw noTextLayer();
  return { title: null, text, warnings: [] };
}
