// lib/engine/report/citation-units.ts — quote spans and sentence units of a section body (ENGINE §17.6)

/** A quoted span; `ref` is the raw marker text when a `[[…]]` marker follows it (optionally after punctuation). */
export type QuoteSpan = { readonly start: number; readonly end: number; readonly protectEnd: number; readonly quote: string; readonly ref: string | null };
/** A sentence or line; `sepBefore` is the whitespace that preceded it; `scope` numbers its paragraph. */
export type TextUnit = { readonly start: number; readonly end: number; readonly text: string; readonly sepBefore: string; readonly scope: number };
export type JoinedUnit = { readonly unit: TextUnit; readonly text: string | null };

/** Double quotes (straight, curly, guillemets) may wrap lines inside a paragraph; single quotes must open and close outside words. */
const QUOTE_SPAN = /["“«]((?:(?!\n[ \t>]*\n)[^"“”«»]){1,1200}?)["”»]|(?<![\p{L}\p{N}])['‘]([^'‘’\n]{1,600}?)['’](?![\p{L}\p{N}])/gu;
const ATTACHED_MARKER = /^[.,;:!?…]*\s*\[\[([^\]\n]{0,20})\]\]/;
const SEPARATOR = /(?<=[.!?…])[ \t]+|[ \t]*\n\s*/g;
const PARAGRAPH_BREAK = /\n[ \t]*\n/;
const BLOCKQUOTE_JOIN = /\n[ \t]*>?[ \t]*/g;
const STUB_LINE = /^\s*(?:[-*+]|\d+\.|>)\s*$/;
export const MARKER = /\[\[([^\]\n]{0,20})\]\]/g;
/**
 * Quote characters left after verified spans are removed: any one of them in a cited paragraph fails closed.
 * A single quote counts only when it opens a word, so apostrophes (it's) and plural possessives (players') stay.
 */
export const RESIDUAL_QUOTE = /["“”«»]|(?<![\p{L}\p{N}])['‘’](?=[\p{L}\p{N}])/u;

export function findQuoteSpans(text: string): QuoteSpan[] {
  return [...text.matchAll(QUOTE_SPAN)].map((m) => {
    const end = m.index + m[0].length;
    const marker = ATTACHED_MARKER.exec(text.slice(end, end + 40));
    const quote = (m[1] ?? m[2] ?? "").replace(BLOCKQUOTE_JOIN, " ");
    return { start: m.index, end, protectEnd: marker ? end + marker[0].length : end, quote, ref: marker ? (marker[1] ?? "") : null };
  });
}

const inside = (at: number, spans: readonly QuoteSpan[]): boolean => spans.some((s) => at > s.start && at < s.protectEnd);

/** Splits at sentence ends and line breaks that are not inside a quote or between a quote and its marker. */
export function splitUnits(text: string, spans: readonly QuoteSpan[]): TextUnit[] {
  const seps = [...text.matchAll(SEPARATOR)].filter((m) => !inside(m.index, spans));
  const units: TextUnit[] = [];
  let start = 0;
  let sepBefore = "";
  let scope = 0;
  for (const sep of seps) {
    if (sep.index > start) {
      units.push({ start, end: sep.index, text: text.slice(start, sep.index), sepBefore, scope });
      sepBefore = "";
    }
    sepBefore += sep[0];
    if (PARAGRAPH_BREAK.test(sep[0])) scope += 1;
    start = sep.index + sep[0].length;
  }
  return start < text.length ? [...units, { start, end: text.length, text: text.slice(start), sepBefore, scope }] : units;
}

/** A paragraph made only of markers (and punctuation) belongs to the paragraph before it, so a quote cannot be cited from afar. */
export function mergeMarkerOnlyScopes(units: readonly TextUnit[]): TextUnit[] {
  const markerOnly = (scope: number): boolean => units.filter((u) => u.scope === scope).every((u) => u.text.replace(MARKER, "").replace(/[\s.,;:!?…>*+-]/g, "") === "");
  const remap = new Map<number, number>();
  for (const scope of new Set(units.map((u) => u.scope))) remap.set(scope, scope > 0 && markerOnly(scope) ? (remap.get(scope - 1) ?? scope - 1) : scope);
  return units.map((u) => ({ ...u, scope: remap.get(u.scope) ?? u.scope }));
}

const newlines = (s: string): number => (s.match(/\n/g) ?? []).length;

/** The separator before a kept unit: the widest line break in the gap (plus its own indentation), else one space. */
function gapSeparator(gap: readonly string[], own: string): string {
  const breaks = Math.max(0, ...gap.map(newlines));
  if (breaks === 0) return " ";
  return "\n".repeat(breaks) + (own.includes("\n") ? own.slice(own.lastIndexOf("\n") + 1) : "");
}

/** Rebuilds the body from the kept units; list bullets or quote marks left empty by a drop are removed. */
export function joinUnits(units: readonly JoinedUnit[]): string {
  const parts: string[] = [];
  let gap: string[] = [];
  for (const { unit, text } of units) {
    gap = [...gap, unit.sepBefore];
    if (text === null) continue;
    parts.push(parts.length === 0 ? text : `${gapSeparator(gap, unit.sepBefore)}${text}`);
    gap = [];
  }
  return parts.join("").split("\n").filter((line) => !STUB_LINE.test(line)).map((line) => line.trimEnd()).join("\n").replace(/\n{3,}/g, "\n\n").trim();
}
