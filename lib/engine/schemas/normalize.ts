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

/** C0 and C1 control characters except tab, line feed and carriage return. */
const CONTROL_CHARACTERS = /[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F-\u009F]/g;
/** Zero-width space, non-joiner and joiner, word joiner and the byte-order mark. */
const ZERO_WIDTH_CHARACTERS = /[\u200B-\u200D\u2060\uFEFF]/g;

/**
 * Well-formed (a lone surrogate becomes U+FFFD), without control or zero-width characters, then NFC.
 * Stripping first lets NFC compose across a removed character ("e", U+200B, U+0301 becomes "é"),
 * so scrubbing is idempotent.
 */
function scrub(text: string): string {
  return text
    .toWellFormed()
    .replace(CONTROL_CHARACTERS, "")
    .replace(ZERO_WIDTH_CHARACTERS, "")
    .normalize("NFC");
}

/** Scrubbed (see `scrub`), every whitespace run collapsed to one space, trimmed. */
export function cleanText(text: string): string {
  return scrub(text).replace(/\s+/g, " ").trim();
}

/** Scrubbed Markdown: tabs and newlines kept, trailing spaces dropped, 3+ blank lines cut to 2. */
export function cleanMarkdown(text: string): string {
  return scrub(text)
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

/** Length in code points: the unit of `truncate` and of Zod's string length checks. */
export function codePointLength(text: string): number {
  return Array.from(text).length;
}

/** Appends `fill` (one code point) until `text` has at least `min` code points. */
export function padToCodePoints(text: string, min: number, fill: string): string {
  const missing = min - codePointLength(text);
  return missing > 0 ? `${text}${fill.repeat(missing)}` : text;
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

/** Words of the cleaned text (text of only zero-width characters has none). */
export function countWords(text: string): number {
  const cleaned = cleanText(text);
  return cleaned === "" ? 0 : cleaned.split(" ").length;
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

/** Lowercase letters NFKD keeps whole, spelled the way slugs and handles write them. */
const TRANSLITERATIONS: Readonly<Record<string, string>> = {
  "\u00df": "ss",
  "\u00e6": "ae",
  "\u0153": "oe",
  "\u00f8": "o",
  "\u0142": "l",
  "\u0111": "d",
};
const TRANSLITERATED_LETTERS = /[\u00df\u00e6\u0153\u00f8\u0142\u0111]/g;

/** Lowercase without accents: NFKD minus combining marks, then ss, ae, oe, o, l and d. */
export function foldAccents(text: string): string {
  return text
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(TRANSLITERATED_LETTERS, (letter) => TRANSLITERATIONS[letter] ?? letter);
}

/** kebab-case slug of at most `max` characters ("" when nothing alphanumeric remains). */
export function slugify(text: string, max = 32): string {
  return foldAccents(text)
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, max)
    .replace(/-+$/, "");
}

/** snake_case identifier starting with a letter ("" when impossible). */
export function snakeCase(text: string, max = 40): string {
  const value = foldAccents(text)
    .replace(/[^a-z0-9]+/g, "_")
    .replace(/^_+|_+$/g, "")
    .slice(0, max)
    .replace(/_+$/, "");
  return /^[a-z]/.test(value) ? value : "";
}

/** Comparison key for quotes and names: scrubbed, NFKC, lowercase, straight quotes, one space. */
export function looseKey(text: string): string {
  return scrub(text)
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

/** Currency signs dropped before a value is read as a number: $, cent to yen, U+20A0-U+20BF. */
const CURRENCY_SIGNS = /[$\u00a2-\u00a5\u20a0-\u20bf]/g;
const PLAIN_NUMBER = /^-?\d+(\.\d+)?$/;
const GROUPED_NUMBER = /^-?\d{1,3}(,\d{3})+(\.\d+)?$/;

/** "249", "$249", "1,299.50" or "-5" as a number; anything else, or a non-finite value, null. */
function parseNumber(text: string): number | null {
  const bare = text.replace(CURRENCY_SIGNS, "").trim();
  const digits = GROUPED_NUMBER.test(bare) ? bare.replace(/,/g, "") : bare;
  if (!PLAIN_NUMBER.test(digits)) return null;
  const value = Number(digits);
  return Number.isFinite(value) ? value : null;
}

function parseVarValue(raw: string): WorldVarValue {
  const value = cleanText(raw);
  const number = parseNumber(value);
  if (number !== null) return number;
  const lower = value.toLowerCase();
  if (lower === "true" || lower === "false") return lower === "true";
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
