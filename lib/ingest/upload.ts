import { INGEST_LIMITS } from "@/lib/config/limits";
import { LimitExceededError } from "@/lib/utils/errors";

import { detectFileType, type DetectedKind } from "./detect";

export interface ValidatedUpload {
  readonly kind: DetectedKind;
  readonly mimeType: string;
  /** Display-safe file name (seed_documents.filename). */
  readonly safeName: string;
  /** File name without its extension: the seed's default title. */
  readonly stem: string;
  readonly byteSize: number;
  readonly bytes: Uint8Array;
}

/** Longest stored file name, in characters (code points, as Zod counts; ARCHITECTURE.md section 10.3). */
const MAX_FILENAME_CHARS = 200;
/** A final `.ext` of letters and digits, kept whole when a name is shortened (detect.ts reads it). */
const EXTENSION = /\.[a-z0-9]{1,16}$/i;

/**
 * Code point ranges stripped from file names: C0 controls, DEL and C1 controls, and the bidi
 * embeddings, overrides and isolates (U+202A-U+202E, U+2066-U+2069), which can make "fdp.txt" after
 * a right-to-left override display as "txt.pdf".
 */
const STRIPPED_CODE_POINTS: readonly (readonly [number, number])[] = [
  [0x0000, 0x001f],
  [0x007f, 0x009f],
  [0x202a, 0x202e],
  [0x2066, 0x2069],
];

const isStripped = (ch: string): boolean => {
  const code = ch.codePointAt(0) ?? 0;
  return STRIPPED_CODE_POINTS.some(([from, to]) => code >= from && code <= to);
};

/** At most 200 code points: a longer name loses the end of its stem, never its extension or half a pair. */
function shorten(name: string): string {
  const points = Array.from(name);
  if (points.length <= MAX_FILENAME_CHARS) return name;
  const extension = EXTENSION.exec(name)?.[0] ?? "";
  const stem = points
    .slice(0, MAX_FILENAME_CHARS - extension.length)
    .join("")
    .trimEnd();
  return `${stem}${extension}`;
}

/** File names are display metadata only: no path segments, no control or bidi characters. */
export function sanitizeFilename(name: string): string {
  const base = name.split(/[\\/]/).at(-1) ?? "";
  const clean = Array.from(base)
    .filter((ch) => !isStripped(ch))
    .join("")
    .trim();
  return shorten(clean) || "upload";
}

/** Size cap (413 LIMIT_EXCEEDED) then type detection (400 VALIDATION), API.md section 1.6. */
export function validateUpload(
  input: {
    readonly bytes: Uint8Array;
    readonly filename: string;
    readonly declaredType?: string | null;
  },
  maxBytes: number = INGEST_LIMITS.maxUploadBytes,
): ValidatedUpload {
  if (input.bytes.length > maxBytes) {
    throw new LimitExceededError(
      "File too large (max 4 MB).",
      {
        reason: "upload_too_large",
        limit: "MAX_UPLOAD_BYTES",
        max: maxBytes,
        actual: input.bytes.length,
      },
      413,
    );
  }
  const safeName = sanitizeFilename(input.filename);
  const detected = detectFileType({ ...input, filename: safeName });
  const stem = safeName.replace(/\.[^.]+$/, "") || safeName;
  return { ...detected, safeName, stem, byteSize: input.bytes.length, bytes: input.bytes };
}
