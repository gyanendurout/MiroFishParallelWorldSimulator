import type { DetectedKind } from "../detect";

import { parseDocx } from "./docx";
import { parseHtml } from "./html";
import { parseMarkdown } from "./markdown";
import { parsePdf } from "./pdf";
import { decodeUtf8, parseText, type ParsedDocument } from "./text";

export type { ParsedDocument } from "./text";
export { normalizeSeedText } from "./text";

export interface ParseInput {
  readonly kind: DetectedKind | "html";
  readonly bytes: Uint8Array;
}

/** Dispatch by detected kind (lib/ingest/detect.ts, or a ValidatedUpload); parsers return normalised text. */
export async function parseDocument({ kind, bytes }: ParseInput): Promise<ParsedDocument> {
  switch (kind) {
    case "pdf":
      return parsePdf(bytes);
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
