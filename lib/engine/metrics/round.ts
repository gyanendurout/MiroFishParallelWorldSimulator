// lib/engine/metrics/round.ts
import type { RoundMetrics } from "@/lib/engine/schemas";

import { OPINION } from "../constants";
import { clamp, clamp01, mean, populationSd, shareOf, sum } from "../math";
import { simDay, simLabel } from "../rounds/schedule";
import { gini } from "./gini";

export { gini };
export type MetricsAgent = { readonly id: string; readonly segmentId: string };
export type MetricsState = {
  readonly agentId: string; readonly awareness: number; readonly sentiment: number; readonly intent: number;
  readonly shadowAwareness: number; readonly shadowSentiment: number; readonly shadowIntent: number; readonly active: boolean; readonly exposed: boolean;
};
export type MetricsPost = {
  readonly id: string; readonly seq: number; readonly round: number; readonly kind: "seed" | "event" | "post" | "reply" | "repost" | "quote";
  readonly authorId: string | null; readonly parentId: string | null; readonly quotedId: string | null; readonly engagement: number; readonly brandMentions: readonly string[];
};
export type RoundMetricsInput = {
  readonly round: number; readonly simStartMinute: number;
  /** Population agents only (named actors are excluded from metrics). */
  readonly population: readonly MetricsAgent[];
  /** States after round r; rows of agents outside `population` are ignored. */
  readonly states: readonly MetricsState[];
  /** This run's posts of rounds ≤ r with counters recounted at the end of round r (seed posts excluded, D20). */
  readonly posts: readonly MetricsPost[];
  readonly likesThisRound: number; readonly followsThisRound: number; readonly llmCallsThisRound: number;
  /** "subject" plus the competitor keys. */
  readonly brandKeys: readonly string[];
  /** Round-0 metrics; null while computing round 0. */
  readonly baseline: RoundMetrics | null;
};
type Delta = RoundMetrics["deltaFromBaseline"];
type SegmentMetrics = RoundMetrics["bySegment"][string];
type StateSlice = { readonly awareness: number; readonly sentiment: number; readonly intent: number };

const SENTIMENT_EDGES = [-1, -0.6, -0.2, 0.2, 0.6, 1];
const INTENT_EDGES = [0, 0.2, 0.4, 0.6, 0.8, 1];
const NEG = -0.2;
const POS = 0.2;
const TOP2 = 0.6;

/** Shares per bin; the last bin is closed on the right. All zeros for an empty list. */
export function histogram(values: readonly number[], edges: readonly number[]): number[] {
  const bins = Array.from({ length: edges.length - 1 }, () => 0);
  for (const v of values) {
    const i = Math.max(0, edges.slice(1).findIndex((upper, k) => v < upper || k === edges.length - 2));
    bins[i] = (bins[i] ?? 0) + 1;
  }
  return values.length === 0 ? bins : bins.map((b) => clamp01(b / values.length));
}

const clampSigned = (v: number): number => clamp(v, -1, 1);
const clampNullable = (v: number | null, lo: number, hi: number): number | null => (v === null ? null : clamp(v, lo, hi));

/** Every share and mean is clamped into its schema range, so float drift never fails validation (addendum, T1.2). */
function stateMetrics(states: readonly StateSlice[]) {
  const aware = states.filter((s) => s.awareness >= OPINION.awareThreshold).map((s) => s.sentiment);
  const intents = states.map((s) => s.intent);
  return {
    awarenessRate: clamp01(shareOf(states, (s) => s.awareness >= OPINION.awareThreshold)), sentimentMean: clampNullable(mean(aware), -1, 1),
    sentimentSd: clampNullable(populationSd(aware), 0, Number.POSITIVE_INFINITY), sentimentHist: histogram(aware, SENTIMENT_EDGES),
    negShare: clamp01(shareOf(aware, (s) => s < NEG)), posShare: clamp01(shareOf(aware, (s) => s > POS)),
    intentMean: clamp01(mean(intents) ?? 0), intentSd: clamp(populationSd(intents) ?? 0, 0, Number.POSITIVE_INFINITY),
    intentHist: histogram(intents, INTENT_EDGES), intentTop2Box: clamp01(shareOf(intents, (v) => v >= TOP2)),
  };
}

function delta(now: { awarenessRate: number; sentimentMean: number | null; intentMean: number }, base: Delta | RoundMetrics | SegmentMetrics | null): Delta {
  if (base === null) return { awarenessRate: 0, sentimentMean: now.sentimentMean === null ? null : 0, intentMean: 0 };
  return {
    awarenessRate: now.awarenessRate - base.awarenessRate,
    sentimentMean: now.sentimentMean === null || base.sentimentMean === null ? null : now.sentimentMean - base.sentimentMean,
    intentMean: now.intentMean - base.intentMean,
  };
}

/** E-I over reply / repost / quote edges between population agents, self excluded (ENGINE §13.1). */
export function eiIndex(posts: readonly MetricsPost[], segmentOf: ReadonlyMap<string, string>): { value: number | null; external: number; internal: number } {
  const byId = new Map(posts.map((p) => [p.id, p]));
  let external = 0;
  let internal = 0;
  for (const p of posts) {
    if (p.kind !== "reply" && p.kind !== "repost" && p.kind !== "quote") continue;
    const target = byId.get((p.kind === "reply" ? p.parentId : p.quotedId) ?? "");
    const from = p.authorId === null ? undefined : segmentOf.get(p.authorId);
    const to = target?.authorId === null || target === undefined ? undefined : segmentOf.get(target.authorId);
    if (from === undefined || to === undefined || p.authorId === target?.authorId) continue;
    if (from === to) internal++;
    else external++;
  }
  return { value: external + internal === 0 ? null : clampSigned((external - internal) / (external + internal)), external, internal };
}

export type Cascade = { rootPostId: string; seq: number; size: number; depth: number; breadth: number };

/** Trees of run roots (kinds post and event) through parent and quoted links (ENGINE §13.1, D20). */
export function cascades(posts: readonly MetricsPost[]): Cascade[] {
  const children = new Map<string, MetricsPost[]>();
  for (const p of posts) {
    const up = p.parentId ?? p.quotedId;
    if (up === null) continue;
    const siblings = children.get(up);
    if (siblings) siblings.push(p);
    else children.set(up, [p]);
  }
  return posts.filter((p) => (p.kind === "post" || p.kind === "event") && p.parentId === null && p.quotedId === null).map((root) => {
    let level: MetricsPost[] = [root];
    let size = 0;
    let depth = -1;
    let breadth = 0;
    while (level.length > 0) {
      size += level.length;
      depth += 1;
      breadth = Math.max(breadth, level.length);
      level = level.flatMap((p) => children.get(p.id) ?? []);
    }
    return { rootPostId: root.id, seq: root.seq, size, depth, breadth };
  });
}

function shareOfVoice(posts: readonly MetricsPost[], round: number, keys: readonly string[]): RoundMetrics["shareOfVoice"] {
  const count = (list: readonly MetricsPost[]): Record<string, number> => Object.fromEntries(keys.map((k) => [k, list.filter((p) => p.brandMentions.includes(k)).length]));
  const shares = (counts: Record<string, number>): Record<string, number> => {
    const total = sum(Object.values(counts));
    return Object.fromEntries(keys.map((k) => [k, total === 0 ? 0 : clamp01((counts[k] ?? 0) / total)]));
  };
  const cumulative = count(posts);
  return { round: shares(count(posts.filter((p) => p.round === round))), cumulative: shares(cumulative), mentions: cumulative };
}

function countsFor(input: RoundMetricsInput, popStates: readonly MetricsState[]): RoundMetrics["counts"] {
  const now = input.posts.filter((p) => p.round === input.round);
  const kind = (k: MetricsPost["kind"]): number => now.filter((p) => p.kind === k).length;
  return {
    posts: kind("post"), replies: kind("reply"), reposts: kind("repost"), quotes: kind("quote"), likes: input.likesThisRound, follows: input.followsThisRound,
    events: kind("event"), activeAgents: popStates.filter((s) => s.active).length, exposedAgents: popStates.filter((s) => s.exposed).length, llmCalls: input.llmCallsThisRound,
  };
}

function segmentMetrics(input: RoundMetricsInput, stateOf: ReadonlyMap<string, MetricsState>): Record<string, SegmentMetrics> {
  const segments = [...new Set(input.population.map((a) => a.segmentId))].sort();
  return Object.fromEntries(segments.map((seg) => {
    const members = input.population.filter((a) => a.segmentId === seg);
    const ids = new Set(members.map((a) => a.id));
    const st = stateMetrics(members.map((a) => stateOf.get(a.id)).filter((s): s is MetricsState => s !== undefined));
    const posts = input.posts.filter((p) => p.round === input.round && p.authorId !== null && ids.has(p.authorId)).length;
    const core = { awarenessRate: st.awarenessRate, sentimentMean: st.sentimentMean, intentMean: st.intentMean };
    return [seg, { n: members.length, ...core, negShare: st.negShare, intentTop2Box: st.intentTop2Box, posts, deltaFromBaseline: delta(core, input.baseline?.bySegment[seg] ?? null) }];
  }));
}

function postMetrics(input: RoundMetricsInput, segmentOf: ReadonlyMap<string, string>) {
  const casc = cascades(input.posts).toSorted((a, b) => b.size - a.size || a.seq - b.seq);
  const sizes = casc.map((c) => c.size);
  const now = input.posts.filter((p) => p.round === input.round);
  const authored = new Map<string, number>();
  for (const p of input.posts) if (p.authorId !== null && segmentOf.has(p.authorId)) authored.set(p.authorId, (authored.get(p.authorId) ?? 0) + p.engagement);
  const ei = eiIndex(input.posts, segmentOf);
  return {
    virality: now.filter((p) => p.kind === "repost" || p.kind === "quote").length / Math.max(1, now.filter((p) => p.kind === "post" || p.kind === "event").length),
    topPosts: input.posts.toSorted((a, b) => b.engagement - a.engagement || a.seq - b.seq).slice(0, 5)
      .map((p) => ({ postId: p.id, seq: p.seq, engagement: p.engagement, authorSegmentId: p.authorId === null ? null : (segmentOf.get(p.authorId) ?? null) })),
    cascades: { top: casc.slice(0, 3), count: casc.length, sizeOneShare: clamp01(shareOf(sizes, (s) => s === 1)), meanSize: mean(sizes) ?? 0, maxSize: sizes.reduce((m, v) => Math.max(m, v), 0) },
    eiIndex: ei.value, eiEdges: { external: ei.external, internal: ei.internal }, engagementGini: clamp01(gini([...authored.values()])),
  };
}

/** Every metric of ENGINE §13 for one round (population agents only). */
export function computeRoundMetrics(input: RoundMetricsInput): RoundMetrics {
  const segmentOf = new Map(input.population.map((a) => [a.id, a.segmentId]));
  const stateOf = new Map(input.states.map((s) => [s.agentId, s]));
  const popStates = input.population.map((a) => stateOf.get(a.id)).filter((s): s is MetricsState => s !== undefined);
  const st = stateMetrics(popStates);
  const shadow = stateMetrics(popStates.map((s) => ({ awareness: s.shadowAwareness, sentiment: s.shadowSentiment, intent: s.shadowIntent })));
  const core = { awarenessRate: st.awarenessRate, sentimentMean: st.sentimentMean, intentMean: st.intentMean };
  return {
    round: input.round, simDay: simDay(input.simStartMinute), simLabel: simLabel(input.simStartMinute), population: popStates.length,
    ...st, stanceDiversity: st.sentimentSd, deltaFromBaseline: delta(core, input.baseline), counts: countsFor(input, popStates),
    shareOfVoice: shareOfVoice(input.posts, input.round, input.brandKeys), ...postMetrics(input, segmentOf),
    numericOnly: { awarenessRate: shadow.awarenessRate, sentimentMean: shadow.sentimentMean, intentMean: shadow.intentMean },
    bySegment: segmentMetrics(input, stateOf),
  };
}
