import { REPORT } from "../constants";
import { truncateAtWord } from "../text";

export type CitablePost = { readonly ref: string; readonly postId: string; readonly content: string; readonly engagement: number };
export type CitableNarrative = { readonly ref: string; readonly title: string; readonly summary: string };
export type DroppedCitation = { readonly ref: string; readonly reason: "unknown_ref" | "text_mismatch" };
export type ValidatedBody = { readonly bodyMd: string; readonly kept: number; readonly dropped: readonly DroppedCitation[]; readonly quotedRefs: readonly string[] };
type Lookup = { readonly posts: ReadonlyMap<string, CitablePost>; readonly narratives: ReadonlyMap<string, CitableNarrative> };
type KeptQuote = { readonly ref: string; readonly key: string };
type SegmentResult = { readonly text: string | null; readonly kept: readonly KeptQuote[]; readonly dropped: readonly DroppedCitation[] };

/** A quoted span directly followed by any `[[…]]` marker; malformed refs are captured so they cannot slip through. */
const ATTACHED_QUOTE = /["“]([^"”\n]+)["”]\s*\[\[([^\]\n]{0,20})\]\]/g;
const QUOTED_SPAN = /["“]([^"”\n]+)["”]/g;
const ANY_MARKER = /\[\[([^\]\n]{0,20})\]\]/g;
const VALID_REF = /^[PN]\d+$/;

/** NFKC, lowercase, whitespace collapsed, curly quotes straightened, trailing punctuation trimmed. */
export function normalizeQuote(text: string): string {
  return text.normalize("NFKC").toLowerCase().replace(/[‘’]/g, "'").replace(/[“”]/g, '"').replace(/\s+/g, " ").trim().replace(/[.,;:!?…]+$/u, "").trim();
}

/** Every "…"-separated fragment must occur in the source, in order (D23: narratives match title + summary). */
export function quoteMatches(quote: string, source: string): boolean {
  const haystack = normalizeQuote(source);
  const fragments = quote.split(/…|\.\.\./).map(normalizeQuote).filter((f) => f !== "");
  let from = 0;
  for (const fragment of fragments) {
    const at = haystack.indexOf(fragment, from);
    if (at < 0) return false;
    from = at + fragment.length;
  }
  return fragments.length > 0;
}

function sourceOf(ref: string, look: Lookup): string | null {
  const post = look.posts.get(ref);
  if (post) return post.content;
  const n = look.narratives.get(ref);
  return n ? `${n.title} ${n.summary}` : null;
}

function checkQuote(ref: string, quote: string, look: Lookup): DroppedCitation | null {
  const source = VALID_REF.test(ref) ? sourceOf(ref, look) : null;
  if (source === null) return { ref, reason: "unknown_ref" };
  return quoteMatches(quote, source) ? null : { ref, reason: "text_mismatch" };
}

/** Quoted spans in a cited segment that are not attached to a marker must still match one of the segment's cited sources. */
function detachedMismatch(text: string, attachedAt: ReadonlySet<number>, cited: readonly string[], look: Lookup): DroppedCitation | null {
  if (cited.length === 0) return null;
  const detached = [...text.matchAll(QUOTED_SPAN)].filter((m) => !attachedAt.has(m.index));
  const bad = detached.find((m) => !cited.some((ref) => quoteMatches(m[1] ?? "", sourceOf(ref, look) ?? "")));
  return bad ? { ref: cited[0] ?? "", reason: "text_mismatch" } : null;
}

/** One sentence or blockquote line: text null when a quote fails (the whole segment goes); unknown or malformed bare markers are removed. */
function validateSegment(text: string, look: Lookup): SegmentResult {
  const attached = [...text.matchAll(ATTACHED_QUOTE)].map((m) => ({ at: m.index, quote: m[1] ?? "", ref: (m[2] ?? "").trim() }));
  const problems = attached.flatMap((a) => checkQuote(a.ref, a.quote, look) ?? []);
  if (problems.length > 0) return { text: null, kept: [], dropped: problems };
  const cited = [...text.matchAll(ANY_MARKER)].map((m) => (m[1] ?? "").trim()).filter((ref) => VALID_REF.test(ref) && sourceOf(ref, look) !== null);
  const detached = detachedMismatch(text, new Set(attached.map((a) => a.at)), cited, look);
  if (detached) return { text: null, kept: [], dropped: [detached] };
  const dropped: DroppedCitation[] = [];
  const cleaned = text.replace(ANY_MARKER, (marker: string, raw: string) => {
    const ref = raw.trim();
    if (VALID_REF.test(ref) && sourceOf(ref, look) !== null) return `[[${ref}]]`;
    dropped.push({ ref, reason: "unknown_ref" });
    return "";
  });
  const kept = attached.filter((a) => a.ref.startsWith("P")).map((a) => ({ ref: a.ref, key: `${a.ref}|${normalizeQuote(a.quote)}` }));
  return { text: cleaned, kept, dropped };
}

/** Sentence split at whitespace after . ! ? — never inside an open quote, so a quote cannot be cut away from its marker. */
export function splitSentences(line: string): string[] {
  const out: string[] = [];
  let start = 0;
  let open = false;
  for (let i = 0; i < line.length; i += 1) {
    const ch = line[i];
    if (ch === "“") open = true;
    else if (ch === "”") open = false;
    else if (ch === '"') open = !open;
    else if (!open && /[.!?]/.test(ch ?? "") && /\s/.test(line[i + 1] ?? "")) {
      const next = line.slice(i + 1).search(/\S/);
      if (next < 0) break;
      out.push(line.slice(start, i + 1));
      start = i + 1 + next;
      i = start - 1;
    }
  }
  return [...out, line.slice(start)];
}

/** ENGINE §17.6 rules 2–3 for one section body; `kept` counts distinct (post, quote) pairs so repeats never inflate it. */
export function validateCitations(bodyMd: string, posts: readonly CitablePost[], narratives: readonly CitableNarrative[]): ValidatedBody {
  const look: Lookup = { posts: new Map(posts.map((p) => [p.ref, p])), narratives: new Map(narratives.map((n) => [n.ref, n])) };
  const results: SegmentResult[] = [];
  const lines = bodyMd.split("\n").flatMap((line) => {
    if (line.trimStart().startsWith(">")) {
      const r = validateSegment(line, look);
      results.push(r);
      return r.text === null ? [] : [r.text];
    }
    const segments = splitSentences(line).map((s) => validateSegment(s, look));
    results.push(...segments);
    return [segments.flatMap((r) => r.text ?? []).join(" ").trimEnd()];
  });
  const kept = results.flatMap((r) => r.kept);
  return {
    bodyMd: lines.join("\n").replace(/\n{3,}/g, "\n\n").trim(),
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
  return ["### Voices from the simulation", "", ...picks.flatMap((p) => [`> "${truncateAtWord(p.content.replace(/\s+/g, " ").trim(), REPORT.topUpQuoteChars)}" [[${p.ref}]]`, ""])].join("\n").trim();
}

/** Print form `[post 89ab]`: the last 4 hex characters of the id (addendum G3; ENGINE §17.6 rule 6). */
export function printMarker(postId: string): string {
  return `[post ${postId.replace(/-/g, "").slice(-4)}]`;
}
