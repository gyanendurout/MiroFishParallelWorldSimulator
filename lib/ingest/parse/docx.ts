import JSZip from "jszip";
import mammoth from "mammoth";

import { INGEST_LIMITS } from "@/lib/config/limits";
import { ValidationError } from "@/lib/utils/errors";

import { noText, normalizeSeedText, type ParsedDocument } from "./text";

export interface ZipEntry {
  readonly name: string;
  readonly uncompressedSize: number;
}

const EOCD = 0x06054b50;
const CENTRAL = 0x02014b50;
const ZIP64_LOCATOR = 0x07064b50;
const EOCD_BYTES = 22;
const CENTRAL_HEADER_BYTES = 46;
const ZIP64_LOCATOR_BYTES = 20;
/** The farthest the end record can sit from the end of the file (its comment is at most 64 KB). */
const EOCD_SEARCH_BYTES = 65_557;
const MAX_UINT16 = 0xffff;
const MAX_UINT32 = 0xffffffff;
const MIB = 1_048_576;

/** Offset of the end-of-central-directory record, searched from the end, or -1. */
function findEndRecord(view: DataView): number {
  const last = view.byteLength - EOCD_BYTES;
  for (let i = last; i >= Math.max(0, view.byteLength - EOCD_SEARCH_BYTES); i -= 1)
    if (view.getUint32(i, true) === EOCD) return i;
  return -1;
}

/** Whether the end record uses zip64 (a field at its maximum, or a zip64 locator before it). */
function isZip64(view: DataView, eocd: number): boolean {
  const counts = [view.getUint16(eocd + 8, true), view.getUint16(eocd + 10, true)];
  const sizes = [view.getUint32(eocd + 12, true), view.getUint32(eocd + 16, true)];
  const locator = eocd >= ZIP64_LOCATOR_BYTES ? eocd - ZIP64_LOCATOR_BYTES : -1;
  return (
    counts.includes(MAX_UINT16) ||
    sizes.includes(MAX_UINT32) ||
    (locator >= 0 && view.getUint32(locator, true) === ZIP64_LOCATOR)
  );
}

/**
 * Reads a ZIP central directory (names and declared sizes) without inflating anything, or null when
 * the archive is not one plain directory that every reader sees alike: no zip64; the directory ends
 * exactly where the end record begins (JSZip would otherwise shift every offset, reading a different
 * directory); the end record counts exactly the consecutive records there (JSZip reads them all).
 */
export function listZipEntries(bytes: Uint8Array): ZipEntry[] | null {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const eocd = findEndRecord(view);
  if (eocd < 0 || isZip64(view, eocd)) return null;
  const count = view.getUint16(eocd + 10, true);
  const start = view.getUint32(eocd + 16, true);
  if (start + view.getUint32(eocd + 12, true) !== eocd) return null;
  const entries: ZipEntry[] = [];
  let offset = start;
  while (offset + CENTRAL_HEADER_BYTES <= eocd && view.getUint32(offset, true) === CENTRAL) {
    const nameLength = view.getUint16(offset + 28, true);
    const extra = view.getUint16(offset + 30, true) + view.getUint16(offset + 32, true);
    const name = new TextDecoder().decode(bytes.subarray(offset + 46, offset + 46 + nameLength));
    entries.push({ name, uncompressedSize: view.getUint32(offset + 24, true) });
    offset += CENTRAL_HEADER_BYTES + nameLength + extra;
  }
  return offset === eocd && entries.length === count ? entries : null;
}

const unreadable = (cause?: unknown): ValidationError =>
  new ValidationError(
    "This Word file could not be read.",
    { reason: "corrupt_file" },
    cause === undefined ? undefined : { cause },
  );
const expandsTooFar = (): ValidationError =>
  new ValidationError(
    `This Word file expands to more than ${INGEST_LIMITS.maxDocxUncompressedBytes / MIB} MB.`,
    { reason: "corrupt_file" },
  );

/** The directory rules beyond listZipEntries: at most 1,000 entries, unique names, declared budget. */
function assertDirectory(entries: readonly ZipEntry[]): void {
  if (entries.length > INGEST_LIMITS.maxDocxEntries) throw unreadable();
  if (new Set(entries.map((e) => e.name)).size !== entries.length) throw unreadable();
  const declared = entries.reduce((sum, e) => sum + e.uncompressedSize, 0);
  if (declared > INGEST_LIMITS.maxDocxUncompressedBytes) throw expandsTooFar();
}

/** JSZip's entry stream: a readable-stream Readable, typed as the narrower NodeJS.ReadableStream. */
type EntryStream = NodeJS.ReadableStream & { destroy(): void };

/** One entry streamed out of JSZip, counted onto `used`; the stream is destroyed past the budget. */
function streamInto(file: JSZip.JSZipObject, used: number): Promise<number> {
  return new Promise((resolve, reject) => {
    const stream = file.nodeStream("nodebuffer") as EntryStream;
    let total = used;
    stream.on("data", (chunk: Buffer) => {
      total += chunk.length;
      if (total <= INGEST_LIMITS.maxDocxUncompressedBytes) return;
      stream.destroy();
      reject(expandsTooFar());
    });
    stream.on("error", (error: unknown) => reject(unreadable(error)));
    stream.on("end", () => resolve(total));
  });
}

/**
 * The zip-bomb guard (ARCHITECTURE.md section 10.3), run through the reader mammoth uses: JSZip
 * opens the archive lazily and every entry is streamed out of it against one shared 10 MB budget,
 * so nothing the guard did not count can reach mammoth.
 */
async function assertInflatesWithinBudget(bytes: Uint8Array): Promise<void> {
  const zip = await JSZip.loadAsync(bytes).catch((error: unknown) => {
    throw unreadable(error);
  });
  const files = Object.values(zip.files).filter((file) => !file.dir);
  let used = 0;
  for (const file of files) used = await streamInto(file, used);
}

/** DOCX = ZIP with word/document.xml, at most 10 MB inflated (ARCHITECTURE.md section 10.3). */
export async function parseDocx(bytes: Uint8Array): Promise<ParsedDocument> {
  const entries = listZipEntries(bytes);
  if (!entries?.some((e) => e.name === "word/document.xml")) throw unreadable();
  assertDirectory(entries);
  await assertInflatesWithinBudget(bytes);
  const result = await mammoth.extractRawText({ buffer: Buffer.from(bytes) }).catch((error) => {
    throw unreadable(error);
  });
  const text = normalizeSeedText(result.value);
  if (text === "") throw noText();
  const images = entries.filter((e) => e.name.startsWith("word/media/")).length;
  const warning = images === 1 ? "1 image ignored" : `${images} images ignored`;
  return { title: null, text, warnings: images > 0 ? [warning] : [] };
}
