import type { SeedDto } from "@/lib/engine/schemas/dto";

export type { SeedDto };

/** Client-side seed rules (UI §5.3, API.md §1.6). The server enforces every one of them again. */
export const MAX_UPLOAD_BYTES = 4 * 1024 * 1024;
export const PASTE_MIN_CHARS = 50;
export const ACCEPTED_EXTENSIONS = [".pdf", ".docx", ".txt", ".md", ".markdown"] as const;
const BYTES_PER_MB = 1024 * 1024;

type FileLike = Readonly<{ name: string; size: number }>;
type ErrorLike = Readonly<{ code: string; message: string; details?: unknown }>;
export type RejectedFile = Readonly<{ name: string; reason: string }>;

const isSupported = (name: string): boolean =>
  ACCEPTED_EXTENSIONS.some((extension) => name.toLowerCase().endsWith(extension));

export function precheckFiles<F extends FileLike>(
  files: readonly F[],
): { accepted: F[]; rejected: RejectedFile[] } {
  return {
    accepted: files.filter((f) => isSupported(f.name) && f.size <= MAX_UPLOAD_BYTES),
    rejected: files.flatMap((f) => {
      if (!isSupported(f.name)) {
        return [{ name: f.name, reason: "Unsupported file type. Use PDF, DOCX, TXT or MD." }];
      }
      return f.size > MAX_UPLOAD_BYTES
        ? [{ name: f.name, reason: "File too large (max 4 MB)" }]
        : [];
    }),
  };
}

const URL_REASONS: Readonly<Record<string, string>> = {
  blocked_address: "This address can't be fetched.",
  fetch_timeout: "The site didn't answer within 10 seconds. Try again, or paste the text instead.",
  fetch_failed: "Couldn't fetch that page. Check the address, or paste the text instead.",
  unsupported_content_type: "That link isn't a web page or text file. Paste the text instead.",
};

function reasonOf(details: unknown): string {
  if (typeof details !== "object" || details === null || !("reason" in details)) return "";
  return String((details as { reason: unknown }).reason);
}

export function urlErrorMessage(error: ErrorLike): string {
  if (error.code === "LIMIT_EXCEEDED")
    return "That page is over 5 MB. Paste the part you need instead.";
  return URL_REASONS[reasonOf(error.details)] ?? error.message;
}

export function countWords(text: string): number {
  return text.trim().split(/\s+/).filter(Boolean).length;
}

export function pastedTextError(text: string): string | null {
  return text.trim().length < PASTE_MIN_CHARS ? "Paste at least 50 characters." : null;
}

function hostOf(url: string): string {
  try {
    return new URL(url).hostname.replace(/^www\./, "");
  } catch {
    // A stored URL that does not parse is still worth showing as typed.
    return url;
  }
}

export function seedSourceLabel(
  seed: Readonly<{ kind: string; sourceUrl: string | null; byteSize: number | null }>,
): string {
  if (seed.kind === "url" && seed.sourceUrl) return hostOf(seed.sourceUrl);
  if (seed.kind === "file" && seed.byteSize !== null) {
    return `${(seed.byteSize / BYTES_PER_MB).toFixed(1)} MB`;
  }
  return "Pasted text";
}

/** Count and words for the wizard summary ("3 · 5,120 words"). */
export function seedSummary(seeds: readonly Readonly<{ wordCount: number }>[]) {
  return { count: seeds.length, words: seeds.reduce((sum, seed) => sum + seed.wordCount, 0) };
}
