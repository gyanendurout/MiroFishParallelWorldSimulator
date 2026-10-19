import { inflateRawSync } from "node:zlib";

import mammoth from "mammoth";

import { INGEST_LIMITS } from "@/lib/config/limits";
import { ValidationError } from "@/lib/utils/errors";

import { noText, normalizeSeedText, type ParsedDocument } from "./text";

export interface ZipEntry {
  readonly name: string;
  readonly uncompressedSize: number;
  /** 0 stored, 8 deflated; mammoth's ZIP reader supports nothing else. */
  readonly method: number;
  readonly compressedSize: number;
  /** Offset of the entry's local file header. */
  readonly localOffset: number;
}

const EOCD = 0x06054b50;
const CENTRAL = 0x02014b50;
const LOCAL = 0x04034b50;
const LOCAL_HEADER_BYTES = 30;
const STORED = 0;
const DEFLATED = 8;
const MIB = 1_048_576;

/** Reads a ZIP central directory (names, methods and sizes) without inflating anything. */
export function listZipEntries(bytes: Uint8Array): ZipEntry[] | null {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  let eocd = -1;
  for (let i = bytes.length - 22; i >= Math.max(0, bytes.length - 65_557); i -= 1) {
    if (view.getUint32(i, true) === EOCD) {
      eocd = i;
      break;
    }
  }
  if (eocd < 0) return null;
  const count = view.getUint16(eocd + 10, true);
  let offset = view.getUint32(eocd + 16, true);
  const entries: ZipEntry[] = [];
  for (let n = 0; n < count; n += 1) {
    if (offset + 46 > bytes.length || view.getUint32(offset, true) !== CENTRAL) return null;
    const nameLength = view.getUint16(offset + 28, true);
    const extra = view.getUint16(offset + 30, true) + view.getUint16(offset + 32, true);
    const name = new TextDecoder().decode(bytes.subarray(offset + 46, offset + 46 + nameLength));
    entries.push({
      name,
      method: view.getUint16(offset + 10, true),
      compressedSize: view.getUint32(offset + 20, true),
      uncompressedSize: view.getUint32(offset + 24, true),
      localOffset: view.getUint32(offset + 42, true),
    });
    offset += 46 + nameLength + extra;
  }
  return entries;
}

const unreadable = (): ValidationError =>
  new ValidationError("This Word file could not be read.", { reason: "corrupt_file" });
const expandsTooFar = (): ValidationError =>
  new ValidationError(
    `This Word file expands to more than ${INGEST_LIMITS.maxDocxUncompressedBytes / MIB} MB.`,
    { reason: "corrupt_file" },
  );

/** An entry's compressed bytes: after its local header, as many as the central directory says. */
function entryData(bytes: Uint8Array, entry: ZipEntry): Uint8Array {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const at = entry.localOffset;
  if (at + LOCAL_HEADER_BYTES > bytes.length || view.getUint32(at, true) !== LOCAL)
    throw unreadable();
  const variable = view.getUint16(at + 26, true) + view.getUint16(at + 28, true);
  const start = at + LOCAL_HEADER_BYTES + variable;
  if (start + entry.compressedSize > bytes.length) throw unreadable();
  return bytes.subarray(start, start + entry.compressedSize);
}

const isOutputCap = (error: unknown): boolean =>
  error instanceof RangeError && (error as NodeJS.ErrnoException).code === "ERR_BUFFER_TOO_LARGE";

/** An entry's real inflated size; inflation stops once it passes `remaining` bytes. */
function inflatedSize(bytes: Uint8Array, entry: ZipEntry, remaining: number): number {
  const data = entryData(bytes, entry);
  if (entry.method === STORED) return data.length;
  if (entry.method !== DEFLATED) throw unreadable();
  try {
    return inflateRawSync(data, { maxOutputLength: Math.max(remaining, 1) }).length;
  } catch (error) {
    throw isOutputCap(error) ? expandsTooFar() : unreadable();
  }
}

/**
 * The zip-bomb guard (ARCHITECTURE.md section 10.3): declared sizes first, then every entry really
 * inflated against one shared budget, so a directory that under-declares cannot reach mammoth.
 */
function assertInflatesWithinBudget(bytes: Uint8Array, entries: readonly ZipEntry[]): void {
  const budget = INGEST_LIMITS.maxDocxUncompressedBytes;
  if (entries.length > INGEST_LIMITS.maxDocxEntries) throw unreadable();
  if (entries.reduce((sum, e) => sum + e.uncompressedSize, 0) > budget) throw expandsTooFar();
  let used = 0;
  for (const entry of entries) {
    used += inflatedSize(bytes, entry, budget - used);
    if (used > budget) throw expandsTooFar();
  }
}

/** DOCX = ZIP with word/document.xml, at most 10 MB inflated (ARCHITECTURE.md section 10.3). */
export async function parseDocx(bytes: Uint8Array): Promise<ParsedDocument> {
  const entries = listZipEntries(bytes);
  if (!entries?.some((e) => e.name === "word/document.xml")) throw unreadable();
  assertInflatesWithinBudget(bytes, entries);
  const result = await mammoth.extractRawText({ buffer: Buffer.from(bytes) }).catch(() => {
    throw unreadable();
  });
  const text = normalizeSeedText(result.value);
  if (text === "") throw noText();
  const images = entries.filter((e) => e.name.startsWith("word/media/")).length;
  const warning = images === 1 ? "1 image ignored" : `${images} images ignored`;
  return { title: null, text, warnings: images > 0 ? [warning] : [] };
}
