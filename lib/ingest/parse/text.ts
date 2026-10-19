import { LimitExceededError, ValidationError } from "@/lib/utils/errors";

/** What every parser returns; `text` is already normalised for `seed_documents.content_text`. */
export interface ParsedDocument {
  readonly title: string | null;
  readonly text: string;
  readonly warnings: readonly string[];
}

/**
 * Trailing spaces and tabs of a line. The lookbehind starts a match only at the first character of a
 * run, so a long run that never reaches a line end is scanned once, not once per position (ReDoS).
 */
const TRAILING_BLANKS = /(?<![ \t])[ \t]+$/gm;

/** DATA_MODEL.md section 4.2: NFC, CRLF -> LF, trailing spaces dropped, 3+ blank lines -> 2. */
export function normalizeSeedText(text: string): string {
  return text
    .normalize("NFC")
    .replace(/\r\n?/g, "\n")
    .replace(TRAILING_BLANKS, "")
    .replace(/\n{4,}/g, "\n\n\n")
    .trim();
}

/** Strict UTF-8 without NUL bytes (ARCHITECTURE.md section 10.3); a BOM is stripped. */
export function decodeUtf8(bytes: Uint8Array): string {
  let text: string;
  try {
    text = new TextDecoder("utf-8", { fatal: true, ignoreBOM: false }).decode(bytes);
  } catch {
    throw new ValidationError("Unsupported file type: the text is not valid UTF-8.", {
      reason: "unsupported_type",
    });
  }
  if (text.includes("\u0000")) {
    throw new ValidationError("Unsupported file type: the file looks binary.", {
      reason: "unsupported_type",
    });
  }
  return text;
}

export function noText(): ValidationError {
  return new ValidationError("No readable text was found in this file.", { reason: "no_text" });
}

/** 422 for a document with more text than `max` characters (by default MAX_SEED_CHARS, API.md 1.6). */
export function tooMuchText(max: number): LimitExceededError {
  return new LimitExceededError(
    `This file has more text than a scenario can hold (at most ${max.toLocaleString("en-US")} characters).`,
    { limit: "MAX_SEED_CHARS", max },
  );
}

/** Plain text and pasted text. */
export function parseText(bytes: Uint8Array): ParsedDocument {
  const text = normalizeSeedText(decodeUtf8(bytes));
  if (text === "") throw noText();
  return { title: null, text, warnings: [] };
}
