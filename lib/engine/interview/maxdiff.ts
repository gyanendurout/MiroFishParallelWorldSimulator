import type { PanelResults } from "@/lib/engine/schemas";

import type { Rng } from "../random";

/** Phase 1's MaxDiffResultSchema (PanelResults.maxdiff): scores on 0–100. */
export type MaxDiffResult = NonNullable<PanelResults["maxdiff"]>;
export const MAXDIFF_SET_SIZE = 4;
const MAX_ITEMS = 8;

/** S = ceil(3K/4) sets of 4 from a balanced rotation of a seeded shuffle (D26 stream …:maxdiff:{agentIndex}). */
export function maxdiffDesign(itemCount: number, rng: Pick<Rng, "shuffle">): number[][] {
  if (itemCount < MAXDIFF_SET_SIZE || itemCount > MAX_ITEMS) throw new RangeError("MaxDiff needs 4–8 items");
  const counts = new Array<number>(itemCount).fill(0);
  const sets: number[][] = [];
  for (let s = 0; s < Math.ceil((3 * itemCount) / 4); s++) {
    // least-shown items first (seeded tie-break), so counts stay within 1 of each other; set order reshuffled against position bias
    const picked = rng.shuffle(Array.from({ length: itemCount }, (_, i) => i)).toSorted((a, b) => (counts[a] ?? 0) - (counts[b] ?? 0)).slice(0, MAXDIFF_SET_SIZE);
    for (const i of picked) counts[i] = (counts[i] ?? 0) + 1;
    sets.push(rng.shuffle(picked));
  }
  return sets;
}

export type MaxDiffAnswer = { readonly segmentId: string | null; readonly sets: readonly (readonly number[])[]; readonly best: readonly (number | null)[]; readonly worst: readonly (number | null)[] };

function scoreItems(items: readonly string[], answers: readonly MaxDiffAnswer[]): MaxDiffResult["items"] {
  return items.map((label, i) => {
    // a set counts only when both picks are members of it and differ (unmapped / invalid picks are ignored)
    const valid = (x: { set: readonly number[]; best: number | null | undefined; worst: number | null | undefined }): boolean =>
      typeof x.best === "number" && typeof x.worst === "number" && x.best !== x.worst && x.set.includes(x.best) && x.set.includes(x.worst);
    const shown = answers.flatMap((a) => a.sets.map((set, s) => ({ set, best: a.best[s], worst: a.worst[s] }))).filter((x) => valid(x) && x.set.includes(i));
    const best = shown.filter((x) => x.best === i).length;
    const worst = shown.filter((x) => x.worst === i).length;
    const raw = shown.length === 0 ? 0 : (best - worst) / shown.length;
    return { label, score: 50 * (raw + 1), best, worst, appearances: shown.length };
  });
}

/** score = 50·((best − worst) / appearances + 1) ∈ [0, 100]; overall and by segment. */
export function scoreMaxDiff(input: { readonly items: readonly string[]; readonly answers: readonly MaxDiffAnswer[] }): MaxDiffResult {
  const segments = [...new Set(input.answers.map((a) => a.segmentId ?? "unknown"))].sort();
  return {
    items: scoreItems(input.items, input.answers),
    bySegment: Object.fromEntries(segments.map((seg) => [seg, scoreItems(input.items, input.answers.filter((a) => (a.segmentId ?? "unknown") === seg)).map((s) => ({ label: s.label, score: s.score }))])),
  };
}
