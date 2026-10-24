// lib/engine/report/selection.ts — post selection, verdict inputs and the stable pack hash (ENGINE §17.1, §17.5)
import type { NarrativeRecord, PostRecord } from "@/lib/db/repositories";
import type { RoundMetrics, VariantLetter, VerdictInputs } from "@/lib/engine/schemas";

import { REPORT, VERDICT } from "../constants";
import { canonicalJson, sha256Hex } from "../hash";
import { band } from "../metrics/aggregate";

const bySeq = (a: PostRecord, b: PostRecord): number => a.round - b.round || a.seq - b.seq;
const byEngagement = (a: PostRecord, b: PostRecord): number => b.engagement - a.engagement || a.seq - b.seq;

const interleave = <T>(a: readonly T[], b: readonly T[]): T[] => Array.from({ length: Math.max(a.length, b.length) }, (_, i) => [a[i], b[i]]).flat().filter((x): x is T => x !== undefined);

/**
 * ENGINE §17.1: top 6 per round, every narrative post, 10 most negative and positive with engagement ≥ 1; de-duplicated, (round, seq).
 * Over `limit`, posts are kept by priority: narrative representatives, then the extremes, then each round's top posts rank by rank.
 */
export function selectPackPosts(posts: readonly PostRecord[], narrativePostIds: ReadonlySet<string>, limit: number = Number.POSITIVE_INFINITY): PostRecord[] {
  const rounds = [...new Set(posts.map((p) => p.round))].toSorted((a, b) => a - b);
  const engaged = posts.filter((p) => p.engagement >= 1);
  const perRound = rounds.map((r) => posts.filter((p) => p.round === r).toSorted(byEngagement).slice(0, REPORT.topPostsPerRound));
  const byRank = Array.from({ length: REPORT.topPostsPerRound }, (_, k) => perRound.flatMap((list) => list[k] ?? []));
  const priority = [
    ...posts.filter((p) => narrativePostIds.has(p.id)).toSorted(bySeq),
    ...interleave(engaged.toSorted((a, b) => a.sentiment - b.sentiment || a.seq - b.seq).slice(0, REPORT.extremePosts), engaged.toSorted((a, b) => b.sentiment - a.sentiment || a.seq - b.seq).slice(0, REPORT.extremePosts)),
    ...byRank.flat(),
  ];
  return [...new Map(priority.map((p) => [p.id, p])).values()].slice(0, Math.max(0, limit)).toSorted(bySeq);
}

/** Splits the pack's post cap fairly across groups: smaller needs are met first and their unused share goes to the others. */
export function allocatePostQuotas(available: readonly number[], cap: number): number[] {
  const order = available.map((n, i) => ({ n, i })).toSorted((a, b) => a.n - b.n || a.i - b.i);
  const given = order.reduce<{ readonly byIndex: ReadonlyMap<number, number>; readonly left: number }>((acc, { n, i }, k) => {
    const take = Math.min(n, Math.floor(acc.left / (order.length - k)));
    return { byIndex: new Map([...acc.byIndex, [i, take]]), left: acc.left - take };
  }, { byIndex: new Map(), left: cap });
  return available.map((_, i) => given.byIndex.get(i) ?? 0);
}

export type ReplicaFinal = { readonly replicaIndex: number; readonly metrics: RoundMetrics };
type SegmentMetrics = RoundMetrics["bySegment"][string];
type FinalNarrative = Pick<NarrativeRecord, "kind" | "stance" | "momentum" | "shareOfPosts">;

function segmentMedian(finals: readonly RoundMetrics[], id: string, pick: (s: SegmentMetrics) => number | null): number | null {
  return band(finals.map((m) => {
    const s = m.bySegment[id];
    return s ? pick(s) : null;
  })).median;
}

/** RedSeg: share ≥ 0.10 and final sentiment ≤ −0.25 or negShare ≥ 0.5 (a null median never qualifies). */
function isRedSegment(finals: readonly RoundMetrics[], s: { readonly id: string; readonly share: number }): boolean {
  if (s.share < VERDICT.redSegmentMinShare) return false;
  const sentiment = segmentMedian(finals, s.id, (x) => x.sentimentMean);
  const neg = segmentMedian(finals, s.id, (x) => x.negShare);
  return (sentiment !== null && sentiment <= VERDICT.redSegmentSentiment) || (neg !== null && neg >= VERDICT.redSegmentNegShare);
}

/** ENGINE §17.5 inputs from the evaluated group's replica finals (openCompliance is filled after the risks section, T2.9e). */
export function verdictInputsFor(input: {
  readonly letter: VariantLetter; readonly finals: readonly ReplicaFinal[]; readonly segments: readonly { readonly id: string; readonly share: number }[];
  readonly finalNarratives: readonly FinalNarrative[];
}): VerdictInputs {
  const ms = input.finals.map((f) => f.metrics);
  const good = input.segments.filter((s) => {
    const rise = segmentMedian(ms, s.id, (x) => x.deltaFromBaseline.intentMean);
    return rise !== null && rise >= VERDICT.goodSegmentIntentRise;
  });
  return {
    evaluatedLetter: input.letter,
    sentiment: band(ms.map((m) => m.sentimentMean)),
    negShare: band(ms.map((m) => m.negShare)),
    intentDelta: band(ms.map((m) => m.deltaFromBaseline.intentMean)),
    redSegments: input.segments.filter((s) => isRedSegment(ms, s)).map((s) => s.id),
    goodSegments: good.map((s) => s.id),
    replicas: ms.length,
    openCompliance: false,
    risingNegative: input.finalNarratives.some((n) => n.kind === "narrative" && n.stance === "negative" && n.momentum === "rising" && n.shareOfPosts >= VERDICT.risingNegativeShare),
  };
}

/** sha256 of the canonical pack without `hash`, every id replaced by its stable ref (letter, replica, seq). */
export function packHash<T extends { readonly hash: string }>(pack: T, ids: ReadonlyMap<string, string>): string {
  const text = canonicalJson({ ...pack, hash: "" });
  const longestFirst = [...ids].toSorted((a, b) => b[0].length - a[0].length || a[0].localeCompare(b[0]));
  return sha256Hex(longestFirst.reduce((t, [id, ref]) => (id === "" ? t : t.split(id).join(ref)), text));
}
