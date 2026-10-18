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

/** File names are display metadata only: no path segments, no control characters, 200 characters. */
export function sanitizeFilename(name: string): string {
  const base = name.split(/[\\/]/).at(-1) ?? "";
  const clean = Array.from(base)
    .filter((ch) => (ch.codePointAt(0) ?? 0) >= 0x20 && ch !== "\u007f")
    .join("")
    .trim()
    .slice(0, 200);
  return clean || "upload";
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
