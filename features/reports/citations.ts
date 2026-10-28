import { shortId } from "@/lib/utils/format";
import { runHref } from "@/lib/utils/routes";

type EvidenceLike = Readonly<{ ref: string; postId: string; quote: string | null }>;
export type SectionNote = Readonly<{
  number: number;
  ref: string;
  postId: string | null;
  short: string | null;
  quote: string | null;
}>;

const MARKER = /\[\[([PN]\d+)\]\]/g;
const MAX_UNCITED = 3;

const refsIn = (bodyMd: string): string[] => [...bodyMd.matchAll(MARKER)].map((match) => match[1] ?? "");

/** `[[P12]]` → `[n](#cite-P12)` (react-markdown keeps `#` links); `[[N3]]` → inline readout. Numbering restarts per section. */
export function linkCitations(
  bodyMd: string,
  evidence: readonly EvidenceLike[],
): Readonly<{ markdown: string; notes: readonly SectionNote[] }> {
  const byRef = new Map(evidence.map((entry) => [entry.ref, entry]));
  const refs = [...new Set(refsIn(bodyMd).filter((ref) => ref.startsWith("P")))];
  const numberOf = new Map(refs.map((ref, index) => [ref, index + 1]));
  const markdown = bodyMd.replace(MARKER, (_marker, ref: string) =>
    ref.startsWith("N") ? `\`${ref}\`` : `[${numberOf.get(ref)}](#cite-${ref})`,
  );
  const notes = refs.map((ref, index) => {
    const entry = byRef.get(ref);
    return { number: index + 1, ref, postId: entry?.postId ?? null, short: entry ? shortId(entry.postId) : null, quote: entry?.quote ?? null };
  });
  return { markdown, notes };
}

/** PD-21: validated evidence quotes the prose does not cite render as QuoteCards below it. */
export function uncitedQuotes<E extends EvidenceLike>(bodyMd: string, evidence: readonly E[], max = MAX_UNCITED): E[] {
  const cited = new Set(refsIn(bodyMd));
  return evidence.filter((entry) => entry.quote !== null && !cited.has(entry.ref)).slice(0, max);
}

/** Links open the post in its own replica (R23 `citedPosts`); a post not listed there falls back to replica 0 (EN §17.1). */
export function postHref(groupId: string, postId: string, replica = 0): string {
  return runHref(groupId, { replica: String(replica), post: postId });
}
