// lib/engine/text.ts — slug and cut helpers come from the schema layer (T1.2a); the rest is engine-only
export {
  countWords as wordCount,
  slugify,
  truncateAtWord,
  truncateWords,
} from "@/lib/engine/schemas/normalize";

export function nfc(text: string): string {
  return text.normalize("NFC");
}
/** Token estimate used everywhere in the engine: ceil(chars / 4). */
export function estimateTokens(text: string): number {
  return Math.ceil(text.length / 4);
}
/** NFKC, lowercase, curly quotes straightened, whitespace collapsed. */
export function normalizeForMatch(text: string): string {
  return text
    .normalize("NFKC")
    .toLowerCase()
    .replace(/[\u2018\u2019]/g, "'")
    .replace(/[\u201c\u201d]/g, '"')
    .replace(/\s+/g, " ")
    .trim();
}
/** Case-insensitive whole-word match of any of the names. */
export function mentionsAny(text: string, names: readonly string[]): boolean {
  const haystack = normalizeForMatch(text);
  return names.some((name) => {
    const needle = normalizeForMatch(name);
    if (needle === "") return false;
    const escaped = needle.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    return new RegExp(`(^|[^a-z0-9])${escaped}($|[^a-z0-9])`).test(haystack);
  });
}
