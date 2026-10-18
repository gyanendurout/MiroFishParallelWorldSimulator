import { ValidationError } from "@/lib/utils/errors";

import { listZipEntries } from "./parse/docx";
import { decodeUtf8 } from "./parse/text";

/**
 * Upload type detection (API.md section 1.6, ARCHITECTURE.md section 10.3): extension, declared MIME
 * and magic bytes must agree. The client's MIME claim is never trusted on its own.
 */
export type DetectedKind = "pdf" | "docx" | "markdown" | "text";
export interface DetectedFile {
  readonly kind: DetectedKind;
  readonly mimeType: string;
}

export const MIME_TYPES: Readonly<Record<DetectedKind, string>> = {
  pdf: "application/pdf",
  docx: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  markdown: "text/markdown",
  text: "text/plain",
};
const DECLARED_OK: Readonly<Record<DetectedKind, readonly string[]>> = {
  pdf: ["application/pdf"],
  docx: [MIME_TYPES.docx, "application/zip"],
  markdown: ["text/markdown", "text/x-markdown", "text/plain"],
  text: ["text/plain"],
};

const unsupported = (): ValidationError =>
  new ValidationError("Unsupported file type. Upload a PDF, Word (.docx), Markdown or text file.", {
    reason: "unsupported_type",
  });

function kindFromExtension(filename: string): DetectedKind | null {
  const extension = /\.([a-z0-9]+)$/i.exec(filename)?.[1]?.toLowerCase();
  switch (extension) {
    case "pdf":
      return "pdf";
    case "docx":
      return "docx";
    case "md":
    case "markdown":
      return "markdown";
    case "txt":
      return "text";
    default:
      return null;
  }
}

/** `%PDF-` within the first 1,024 bytes. */
export function hasPdfMagic(bytes: Uint8Array): boolean {
  const head = new TextDecoder("latin1").decode(bytes.subarray(0, 1_024));
  return head.includes("%PDF-");
}

/** ZIP local-file magic `PK\x03\x04` and a `word/document.xml` entry. */
export function isDocxArchive(bytes: Uint8Array): boolean {
  const zip = bytes[0] === 0x50 && bytes[1] === 0x4b && bytes[2] === 0x03 && bytes[3] === 0x04;
  return (
    zip && (listZipEntries(bytes)?.some((entry) => entry.name === "word/document.xml") ?? false)
  );
}

export function detectFileType(input: {
  readonly bytes: Uint8Array;
  readonly filename: string;
  readonly declaredType?: string | null;
}): DetectedFile {
  const kind = kindFromExtension(input.filename);
  if (!kind) throw unsupported();
  const declared = (input.declaredType ?? "").split(";")[0]?.trim().toLowerCase() ?? "";
  if (declared && declared !== "application/octet-stream" && !DECLARED_OK[kind].includes(declared))
    throw unsupported();
  if (kind === "pdf" && !hasPdfMagic(input.bytes)) throw unsupported();
  if (kind === "docx" && !isDocxArchive(input.bytes)) throw unsupported();
  if (kind === "text" || kind === "markdown") decodeUtf8(input.bytes);
  return { kind, mimeType: MIME_TYPES[kind] };
}
