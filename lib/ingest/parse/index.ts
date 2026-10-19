import { getEnv } from "@/lib/config/env";

import type { DetectedKind } from "../detect";

import { parseDocx } from "./docx";
import { parseHtml } from "./html";
import { parseMarkdown } from "./markdown";
import { parsePdf } from "./pdf";
import { decodeUtf8, parseText, tooMuchText, type ParsedDocument } from "./text";

export type { ParsedDocument } from "./text";
export { normalizeSeedText } from "./text";

export interface ParseInput {
  readonly kind: DetectedKind | "html";
  readonly bytes: Uint8Array;
  /** The most text the document may yield; by default MAX_SEED_CHARS, all a scenario can hold. */
  readonly maxChars?: number;
}

function parseKind(kind: ParseInput["kind"], bytes: Uint8Array, maxChars: number) {
  switch (kind) {
    case "pdf":
      return parsePdf(bytes, maxChars);
    case "docx":
      return parseDocx(bytes);
    case "markdown":
      return parseMarkdown(bytes);
    case "text":
      return parseText(bytes);
    case "html":
      return parseHtml(decodeUtf8(bytes));
  }
}

/**
 * Dispatch by detected kind (lib/ingest/detect.ts, or a ValidatedUpload); parsers return normalised
 * text. A document never yields more than `maxChars` characters (422 LIMIT_EXCEEDED, MAX_SEED_CHARS):
 * PDF extraction stops as soon as it passes the cap, the other formats are checked once parsed.
 */
export async function parseDocument(input: ParseInput): Promise<ParsedDocument> {
  const maxChars = input.maxChars ?? getEnv().MAX_SEED_CHARS;
  const parsed = await parseKind(input.kind, input.bytes, maxChars);
  if (parsed.text.length > maxChars) throw tooMuchText(maxChars);
  return parsed;
}
