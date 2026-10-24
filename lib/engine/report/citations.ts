// lib/engine/report/citations.ts — citation validation, the quote top-up and the print form of markers (ENGINE §17.6)
import { REPORT } from "../constants";
import { truncateAtWord } from "../text";
import { findQuoteSpans, joinUnits, MARKER, mergeMarkerOnlyScopes, RESIDUAL_QUOTE, splitUnits, type QuoteSpan, type TextUnit } from "./citation-units";

export type CitablePost = { readonly ref: string; readonly postId: string; readonly content: string; readonly engagement: number };
export type CitableNarrative = { readonly ref: string; readonly title: string; readonly summary: string };
export type DroppedCitation = { readonly ref: string; readonly reason: "unknown_ref" | "text_mismatch" };
export type ValidatedBody = { readonly bodyMd: string; readonly kept: number; readonly dropped: readonly DroppedCitation[]; readonly quotedRefs: readonly string[] };
type Lookup = { readonly posts: ReadonlyMap<string, CitablePost>; readonly narratives: ReadonlyMap<string, CitableNarrative> };
type KeptQuote = { readonly ref: string; readonly key: string };
type UnitResult = { readonly text: string | null; readonly kept: readonly KeptQuote[]; readonly dropped: readonly DroppedCitation[] };

const VALID_REF = /^[PN]\d+$/;
/** A quote shorter than this still validates but does not count toward the 10-quote target. */
const MIN_COUNTED_QUOTE_CHARS = 20;
/** Each fragment of a "…"-stitched quote must be at least this long, so single words cannot be stitched together. */
const MIN_FRAGMENT_CHARS = 12;

/** NFKC, lowercase, whitespace collapsed, curly quotes straightened, trailing punctuation trimmed. */
export function normalizeQuote(text: string): string {
  return text.normalize("NFKC").toLowerCase().replace(/[‘’]/g, "'").replace(/[“”]/g, '"').replace(/\s+/g, " ").trim().replace(/[.,;:!?…]+$/u, "").trim();
}

/** Matching form: inner double quotes and guillemets compare equal to single quotes (the top-up block swaps them). */
const matchForm = (text: string): string => normalizeQuote(text).replace(/["«»]/g, "'");

/** Every "…"-separated fragment must occur in the source, in order (D23: narratives match title + summary). */
export function quoteMatches(quote: string, source: string): boolean {
  const haystack = matchForm(source);
  const fragments = quote.split(/…|\.\.\./).map(matchForm).filter((f) => f !== "");
  if (fragments.length > 1 && fragments.some((f) => f.length < MIN_FRAGMENT_CHARS)) return false;
  let from = 0;
  for (const fragment of fragments) {
    const at = haystack.indexOf(fragment, from);
    if (at < 0) return false;
    from = at + fragment.length;
  }
  return fragments.length > 0;
}

function sourceOf(ref: string, look: Lookup): string | null {
  if (!VALID_REF.test(ref)) return null;
  const post = look.posts.get(ref);
  if (post) return post.content;
  const n = look.narratives.get(ref);
  return n ? `${n.title} ${n.summary}` : null;
}

function checkAttached(span: QuoteSpan, look: Lookup): DroppedCitation | null {
  const ref = (span.ref ?? "").trim();
  const source = sourceOf(ref, look);
  if (source === null) return { ref, reason: "unknown_ref" };
  return quoteMatches(span.quote, source) ? null : { ref, reason: "text_mismatch" };
}

/** Fail closed in a cited paragraph: detached quotes must match a cited source, and no stray quote character may remain. */
function detachedProblem(unit: TextUnit, spans: readonly QuoteSpan[], cited: readonly string[], look: Lookup): DroppedCitation | null {
  if (cited.length === 0) return null;
  const mismatch = { ref: cited[0] ?? "", reason: "text_mismatch" } as const;
  const detached = spans.filter((s) => s.ref === null);
  if (detached.some((s) => !cited.some((ref) => quoteMatches(s.quote, sourceOf(ref, look) ?? "")))) return mismatch;
  const rest = spans.toReversed().reduce((t, s) => `${t.slice(0, s.start - unit.start)} ${t.slice(s.protectEnd - unit.start)}`, unit.text);
  return RESIDUAL_QUOTE.test(rest.replace(MARKER, " ")) ? mismatch : null;
}

function evaluateUnit(unit: TextUnit, allSpans: readonly QuoteSpan[], cited: readonly string[], look: Lookup): UnitResult {
  const spans = allSpans.filter((s) => s.start >= unit.start && s.start < unit.end);
  const attached = spans.filter((s) => s.ref !== null);
  const problems = attached.flatMap((s) => checkAttached(s, look) ?? []);
  if (problems.length > 0) return { text: null, kept: [], dropped: problems };
  const detached = detachedProblem(unit, spans, cited, look);
  if (detached) return { text: null, kept: [], dropped: [detached] };
  const dropped: DroppedCitation[] = [];
  const text = unit.text.replace(MARKER, (_marker: string, raw: string) => {
    const ref = raw.trim();
    if (sourceOf(ref, look) !== null) return `[[${ref}]]`;
    dropped.push({ ref, reason: "unknown_ref" });
    return "";
  });
  const kept = attached
    .map((s) => ({ ref: (s.ref ?? "").trim(), quote: matchForm(s.quote) }))
    .filter((q) => q.ref.startsWith("P") && q.quote.length >= MIN_COUNTED_QUOTE_CHARS)
    .map((q) => ({ ref: q.ref, key: `${q.ref}|${q.quote}` }));
  return { text, kept, dropped };
}

function citedByScope(units: readonly TextUnit[], look: Lookup): ReadonlyMap<number, readonly string[]> {
  const cited = new Map<number, string[]>();
  for (const u of units) {
    const refs = [...u.text.matchAll(MARKER)].map((m) => (m[1] ?? "").trim()).filter((ref) => sourceOf(ref, look) !== null);
    cited.set(u.scope, [...(cited.get(u.scope) ?? []), ...refs]);
  }
  return cited;
}

/** ENGINE §17.6 rules 2–3 for one section body; `kept` counts distinct (post, quote) pairs so repeats never inflate it. */
export function validateCitations(bodyMd: string, posts: readonly CitablePost[], narratives: readonly CitableNarrative[]): ValidatedBody {
  const look: Lookup = { posts: new Map(posts.map((p) => [p.ref, p])), narratives: new Map(narratives.map((n) => [n.ref, n])) };
  const spans = findQuoteSpans(bodyMd);
  const units = mergeMarkerOnlyScopes(splitUnits(bodyMd, spans));
  const cited = citedByScope(units, look);
  const results = units.map((unit) => ({ unit, ...evaluateUnit(unit, spans, cited.get(unit.scope) ?? [], look) }));
  const kept = results.flatMap((r) => r.kept);
  return {
    bodyMd: joinUnits(results),
    kept: new Set(kept.map((k) => k.key)).size,
    dropped: results.flatMap((r) => r.dropped),
    quotedRefs: [...new Set(kept.map((k) => k.ref))],
  };
}

/** Rule 5: a "Voices from the simulation" block with the most engaged eligible posts not yet quoted, up to 10 validated quotes. */
export function topUpQuotes(input: { readonly validatedQuotes: number; readonly eligible: readonly CitablePost[]; readonly alreadyQuoted: ReadonlySet<string> }): string | null {
  const needed = REPORT.minValidatedQuotes - input.validatedQuotes;
  if (needed <= 0 || input.eligible.length < REPORT.minValidatedQuotes) return null;
  const picks = input.eligible.filter((p) => !input.alreadyQuoted.has(p.ref)).toSorted((a, b) => b.engagement - a.engagement || a.ref.localeCompare(b.ref, "en", { numeric: true })).slice(0, needed);
  if (picks.length === 0) return null;
  const quoteLine = (p: CitablePost): string => `> "${truncateAtWord(p.content.replace(/\s+/g, " ").replace(/["“”«»]/g, "'").trim(), REPORT.topUpQuoteChars)}" [[${p.ref}]]`;
  return ["### Voices from the simulation", "", ...picks.flatMap((p) => [quoteLine(p), ""])].join("\n").trim();
}

/** Print form `[post 89ab]`: the last 4 hex characters of the id (addendum G3; ENGINE §17.6 rule 6). */
export function printMarker(postId: string): string {
  return `[post ${postId.replace(/-/g, "").slice(-4)}]`;
}
