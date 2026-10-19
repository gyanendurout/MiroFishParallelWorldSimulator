// lib/engine/scenarios/seeds.ts
import { seedTextStats } from "@/lib/db/repositories/seed-documents";
import { parseDocument } from "@/lib/ingest/parse";
import { validateUpload } from "@/lib/ingest/upload";
import { fetchUrlSafely } from "@/lib/ingest/url-fetch";
import { ValidationError } from "@/lib/utils/errors";

export type SeedSource =
  | {
      readonly kind: "file";
      readonly filename: string;
      readonly declaredType: string;
      readonly bytes: Uint8Array;
      readonly title?: string;
    }
  | { readonly kind: "url"; readonly url: string }
  | { readonly kind: "text"; readonly text: string; readonly title?: string };
export type PreparedSeed = {
  readonly kind: "file" | "url" | "text";
  readonly title: string;
  readonly filename: string | null;
  readonly mimeType: string | null;
  readonly sourceUrl: string | null;
  readonly finalUrl: string | null;
  readonly fetchedAt: Date | null;
  readonly byteSize: number | null;
  readonly contentText: string;
  readonly contentHash: string;
  readonly charCount: number;
  readonly wordCount: number;
  readonly tokenEstimate: number;
  readonly parseWarnings: readonly string[];
};
type SeedMeta = Omit<
  PreparedSeed,
  "contentText" | "contentHash" | "charCount" | "wordCount" | "tokenEstimate"
>;

const EMPTY = {
  filename: null,
  mimeType: null,
  sourceUrl: null,
  finalUrl: null,
  fetchedAt: null,
  byteSize: null,
  parseWarnings: [],
} as const;

/** DM §4.2: NFC, CRLF → LF, ≥ 3 blank lines collapsed to 2, trimmed (plan decision D32). */
export function normalizeSeedText(text: string): string {
  return text
    .normalize("NFC")
    .replace(/\r\n?/g, "\n")
    .replace(/\n(?:[ \t]*\n){3,}/g, "\n\n\n")
    .trim();
}

function firstLine(text: string, max = 80): string {
  return (
    text
      .split("\n")
      .map((l) => l.trim())
      .find((l) => l !== "") ?? "Pasted text"
  ).slice(0, max);
}

/** The derived columns use the repository's own seedTextStats, so the API and the row can never disagree. */
function fromText(text: string, meta: SeedMeta): PreparedSeed {
  const contentText = normalizeSeedText(text);
  if (contentText === "")
    throw new ValidationError("The document contains no text", { reason: "no_text" });
  return { ...meta, contentText, ...seedTextStats(contentText) };
}

/** Validates and parses a seed source into the fields of a seed_documents row (no DB access; Phase 3 inserts it). */
export async function prepareSeed(source: SeedSource): Promise<PreparedSeed> {
  if (source.kind === "text")
    return fromText(source.text, {
      ...EMPTY,
      kind: "text",
      title: source.title?.trim() || firstLine(source.text),
    });
  if (source.kind === "url") {
    const page = await fetchUrlSafely(source.url);
    return fromText(page.text, {
      ...EMPTY,
      kind: "url",
      title: page.title ?? page.finalUrl,
      mimeType: page.contentType,
      sourceUrl: source.url,
      finalUrl: page.finalUrl,
      fetchedAt: page.fetchedAt,
      byteSize: page.byteSize,
      parseWarnings: [...page.warnings],
    });
  }
  const upload = validateUpload({
    filename: source.filename,
    declaredType: source.declaredType,
    bytes: source.bytes,
  });
  const parsed = await parseDocument(upload);
  return fromText(parsed.text, {
    ...EMPTY,
    kind: "file",
    title: source.title ?? upload.stem,
    filename: upload.safeName,
    mimeType: upload.mimeType,
    byteSize: upload.byteSize,
    parseWarnings: [...parsed.warnings],
  });
}
