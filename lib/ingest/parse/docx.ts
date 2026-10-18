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

/** Reads a ZIP central directory (names and declared sizes) without inflating anything. */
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
    entries.push({ name, uncompressedSize: view.getUint32(offset + 24, true) });
    offset += 46 + nameLength + extra;
  }
  return entries;
}

/** DOCX = ZIP with word/document.xml, at most 50 MB uncompressed (ARCHITECTURE.md section 10.3). */
export async function parseDocx(bytes: Uint8Array): Promise<ParsedDocument> {
  const entries = listZipEntries(bytes);
  if (!entries?.some((e) => e.name === "word/document.xml")) {
    throw new ValidationError("This Word file could not be read.", { reason: "corrupt_file" });
  }
  if (
    entries.reduce((sum, e) => sum + e.uncompressedSize, 0) > INGEST_LIMITS.maxDocxUncompressedBytes
  ) {
    throw new ValidationError("This Word file expands to more than 50 MB.", {
      reason: "corrupt_file",
    });
  }
  const result = await mammoth.extractRawText({ buffer: Buffer.from(bytes) }).catch(() => {
    throw new ValidationError("This Word file could not be read.", { reason: "corrupt_file" });
  });
  const text = normalizeSeedText(result.value);
  if (text === "") throw noText();
  const images = entries.filter((e) => e.name.startsWith("word/media/")).length;
  const warning = images === 1 ? "1 image ignored" : `${images} images ignored`;
  return { title: null, text, warnings: images > 0 ? [warning] : [] };
}
