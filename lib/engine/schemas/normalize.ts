import {
  MAX_WORLD_VARS,
  WORLD_VAR_KEY_PATTERN,
  type WorldVars,
  type WorldVarValue,
} from "./common";

/**
 * Deterministic helpers shared by every `normalizeX` bridge (ENGINE.md section 0.3). All functions
 * are pure and total: they never throw except `NormalizationError`, which callers (structuredCall)
 * treat like a schema failure and answer with one repair call.
 */
export class NormalizationError extends Error {
  readonly issues: readonly string[];

  constructor(issues: readonly string[]) {
    super(`Model output could not be normalised: ${issues.join("; ")}`);
    this.name = "NormalizationError";
    this.issues = issues;
  }
}

export function clamp(value: number, min: number, max: number): number {
  return Number.isFinite(value) ? Math.min(max, Math.max(min, value)) : min;
}
export const clamp01 = (value: number): number => clamp(value, 0, 1);
export const clampSigned = (value: number): number => clamp(value, -1, 1);
export const roundTo = (value: number, decimals: number): number => {
  const factor = 10 ** decimals;
  return Math.round(value * factor) / factor;
};

/** NFC, every whitespace run collapsed to one space, trimmed. */
export function cleanText(text: string): string {
  return text.normalize("NFC").replace(/\s+/g, " ").trim();
}

/** NFC Markdown: newlines kept, trailing spaces dropped, 3+ blank lines collapsed to 2. */
export function cleanMarkdown(text: string): string {
  return text
    .normalize("NFC")
    .replace(/\r\n?/g, "\n")
    .replace(/[ \t]+\n/g, "\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

/** Cuts to `max` code points. */
export function truncate(text: string, max: number): string {
  const points = Array.from(text);
  return points.length <= max ? text : points.slice(0, max).join("").trimEnd();
}

/** Cuts to `max` code points at the last whitespace inside the final `window` code points, else hard. */
export function truncateAtWord(text: string, max: number, window = 20): string {
  const points = Array.from(text);
  if (points.length <= max) return text;
  const head = points.slice(0, max);
  for (let i = head.length - 1; i > 0 && i >= head.length - window; i -= 1) {
    if (/\s/.test(head[i] ?? "")) return head.slice(0, i).join("").trimEnd();
  }
  return head.join("").trimEnd();
}

export function countWords(text: string): number {
  const trimmed = text.trim();
  return trimmed === "" ? 0 : trimmed.split(/\s+/).length;
}

export function truncateWords(text: string, maxWords: number): string {
  const words = text.trim().split(/\s+/);
  return words.length <= maxWords ? text.trim() : words.slice(0, maxWords).join(" ");
}

/** First `maxWords` words, cut after the last sentence end inside them when there is one. */
export function cutToSentence(text: string, maxWords: number): string {
  const head = truncateWords(text, maxWords);
  if (head === text.trim()) return head;
  const end = Math.max(head.lastIndexOf(". "), head.lastIndexOf("! "), head.lastIndexOf("? "));
  const lastChar = head.at(-1) ?? "";
  if (/[.!?]/.test(lastChar)) return head;
  return end > 0 ? head.slice(0, end + 1) : head;
}

function fold(text: string): string {
  return text
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase();
}

/** kebab-case slug of at most `max` characters ("" when nothing alphanumeric remains). */
export function slugify(text: string, max = 32): string {
  return fold(text)
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, max)
    .replace(/-+$/, "");
}

/** snake_case identifier starting with a letter ("" when impossible). */
export function snakeCase(text: string, max = 40): string {
  const value = fold(text)
    .replace(/[^a-z0-9]+/g, "_")
    .replace(/^_+|_+$/g, "")
    .slice(0, max)
    .replace(/_+$/, "");
  return /^[a-z]/.test(value) ? value : "";
}

/** Comparison key for quotes and names: NFKC, lowercase, straight quotes, collapsed whitespace. */
export function looseKey(text: string): string {
  return text
    .normalize("NFKC")
    .toLowerCase()
    .replace(/[\u2018\u2019]/g, "'")
    .replace(/[\u201c\u201d]/g, '"')
    .replace(/\s+/g, " ")
    .trim();
}

/** Order-preserving de-duplication by key. */
export function uniqueBy<T>(items: readonly T[], key: (item: T) => string): T[] {
  const seen = new Set<string>();
  return items.filter((item) => {
    const k = key(item);
    if (seen.has(k)) return false;
    seen.add(k);
    return true;
  });
}

export const uniqueStrings = (values: readonly string[]): string[] =>
  uniqueBy(
    values.filter((value) => value !== ""),
    (value) => value,
  );

/** Cleans, slugifies and de-duplicates tags, keeping at most `max`. */
export function slugList(values: readonly string[], max: number): string[] {
  return uniqueStrings(values.map((value) => slugify(value))).slice(0, max);
}

/** Cleans, truncates and de-duplicates free-text list items, keeping at most `max`. */
export function textList(values: readonly string[], maxItems: number, maxChars: number): string[] {
  return uniqueStrings(values.map((value) => truncate(cleanText(value), maxChars))).slice(
    0,
    maxItems,
  );
}

const escapeRegExp = (text: string): string => text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

/** Case-insensitive, word-boundary match of any term (subject name or alias) in `text`. */
export function containsTerm(text: string, terms: readonly string[]): boolean {
  return terms
    .map((term) => cleanText(term))
    .filter((term) => term.length > 0)
    .some((term) =>
      new RegExp(`(^|[^\\p{L}\\p{N}])${escapeRegExp(term)}($|[^\\p{L}\\p{N}])`, "iu").test(text),
    );
}

function parseVarValue(raw: string): WorldVarValue {
  const value = cleanText(raw);
  if (/^-?\d+(\.\d+)?$/.test(value)) return Number(value);
  if (value === "true" || value === "false") return value === "true";
  return truncate(value, 80);
}

/** Wire `{ key, value }[]` to WorldVars: valid keys only, first occurrence wins, at most 12. */
export function parseWorldVars(entries: readonly { key: string; value: string }[]): WorldVars {
  const valid = entries
    .map((entry) => ({ key: snakeCase(entry.key, 32), value: entry.value }))
    .filter((entry) => WORLD_VAR_KEY_PATTERN.test(entry.key));
  const unique = uniqueBy(valid, (entry) => entry.key).slice(0, MAX_WORLD_VARS);
  return Object.fromEntries(unique.map((entry) => [entry.key, parseVarValue(entry.value)]));
}
