import { ENV_TUNABLES, INGEST_LIMITS } from "@/lib/config/limits";

/**
 * Chunking for extraction (ENGINE.md section 2.1): chunks of at most CHUNK_TOKENS (3,000 tokens =
 * 12,000 chars) with CHUNK_OVERLAP_TOKENS (200 tokens = 800 chars) overlap. Cut at the last paragraph
 * break before the limit, else the last sentence end, else the last whitespace, else hard. The next
 * chunk starts `overlap` chars before the cut, moved forward to a word start.
 */
export interface TextChunk {
  readonly index: number;
  readonly start: number;
  readonly end: number;
  readonly text: string;
}
export interface ChunkOptions {
  readonly chunkTokens: number;
  readonly overlapTokens: number;
}

export const DEFAULT_CHUNK_OPTIONS: ChunkOptions = {
  chunkTokens: ENV_TUNABLES.CHUNK_TOKENS.default,
  overlapTokens: ENV_TUNABLES.CHUNK_OVERLAP_TOKENS.default,
};

/** End offset of a chunk that starts at `start` and may not pass `limit`. */
function cutPoint(text: string, start: number, limit: number): number {
  const window = text.slice(start, limit);
  const paragraph = window.lastIndexOf("\n\n");
  if (paragraph > 0) return start + paragraph + 2;
  const sentence = Math.max(
    window.lastIndexOf(". "),
    window.lastIndexOf("! "),
    window.lastIndexOf("? "),
  );
  if (sentence > 0) return start + sentence + 2;
  for (let i = window.length - 1; i > 0; i -= 1) {
    if (/\s/.test(window[i] ?? "")) return start + i + 1;
  }
  return limit;
}

const isWordStart = (text: string, i: number): boolean =>
  /\S/.test(text[i] ?? "") && (i === 0 || /\s/.test(text[i - 1] ?? ""));

/** Start of the chunk after `end`: `overlap` chars back, moved forward to a word start if there is one. */
function nextStart(text: string, start: number, end: number, overlap: number): number {
  const back = Math.max(end - overlap, start + 1);
  for (let i = back; i < end; i += 1) if (isWordStart(text, i)) return i;
  return back;
}

export function chunkText(
  text: string,
  options: ChunkOptions = DEFAULT_CHUNK_OPTIONS,
): TextChunk[] {
  const maxChars = options.chunkTokens * INGEST_LIMITS.charsPerToken;
  const overlap = options.overlapTokens * INGEST_LIMITS.charsPerToken;
  const chunks: TextChunk[] = [];
  for (let start = 0; start < text.length;) {
    const end =
      text.length - start <= maxChars ? text.length : cutPoint(text, start, start + maxChars);
    chunks.push({ index: chunks.length, start, end, text: text.slice(start, end) });
    if (end >= text.length) break;
    start = nextStart(text, start, end, overlap);
  }
  return chunks;
}

/** Each seed document is chunked separately, in creation order; chunk id = (seedDocumentId, chunkIndex). */
export function chunkDocuments(
  documents: readonly { readonly id: string; readonly text: string }[],
  options: ChunkOptions = DEFAULT_CHUNK_OPTIONS,
): Array<TextChunk & { readonly seedDocumentId: string }> {
  return documents.flatMap((doc) =>
    chunkText(doc.text, options).map((chunk) => ({ ...chunk, seedDocumentId: doc.id })),
  );
}
