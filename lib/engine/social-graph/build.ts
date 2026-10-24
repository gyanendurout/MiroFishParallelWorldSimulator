// lib/engine/social-graph/build.ts
import type { ActorRole, NamedActor, Segment } from "@/lib/engine/schemas";

import type { SampledAgent } from "../agents/sample";
import { GRAPH, type ActivityTierName, type InfluenceTierName } from "../constants";
import { clamp01 } from "../math";
import { createRng, streamKey } from "../random";

export type GraphAgent = {
  readonly index: number;
  readonly segmentId: string | null;
  readonly actorRole: ActorRole | null;
  readonly activityTier: ActivityTierName;
  readonly influenceTier: InfluenceTierName;
  readonly communities: readonly string[];
  readonly interestTags: readonly string[];
  readonly outDegreeTarget: number;
  /** Actors only (0 for population agents). */
  readonly followerShare: number;
  readonly actorTags: readonly string[];
};
export type Edge = { readonly follower: number; readonly followee: number };

const INFLUENCE_RANK = { macro: 3, micro: 2, nano: 1 } as const;
export const edgeKey = (follower: number, followee: number): string => `${follower}>${followee}`;

export function toGraphAgent(
  a: Pick<
    SampledAgent,
    "index" | "segmentId" | "actorRole" | "activityTier" | "influenceTier" | "attributes"
  >,
  actor?: NamedActor,
): GraphAgent {
  return {
    index: a.index,
    segmentId: a.segmentId,
    actorRole: a.actorRole,
    activityTier: a.activityTier,
    influenceTier: a.influenceTier,
    communities: a.attributes.communities,
    interestTags: a.attributes.interestTags,
    outDegreeTarget: a.attributes.outDegreeTarget,
    followerShare: actor?.followerShare ?? 0,
    actorTags: actor ? a.attributes.interestTags : [],
  };
}

const isActive = (a: GraphAgent): boolean =>
  a.activityTier === "regular" || a.activityTier === "heavy";

/** w_ij = (0.2 + 3·[same segment] + 1.5·[shared community] + pa(influence_j)) · (1 + 0.5·[j regular or heavy]). */
export function followWeight(i: GraphAgent, j: GraphAgent): number {
  const same = i.segmentId !== null && i.segmentId === j.segmentId ? GRAPH.homophilyWeight : 0;
  const shared = i.communities.some((c) => j.communities.includes(c)) ? GRAPH.communityWeight : 0;
  const base = GRAPH.randomWeight + same + shared + GRAPH.preferentialAttachment[j.influenceTier];
  return base * (1 + (isActive(j) ? GRAPH.activeAuthorBonus : 0));
}

function populationFollows(population: readonly GraphAgent[], worldSeed: number): Edge[] {
  return population.flatMap((i) => {
    const rng = createRng(streamKey(worldSeed, "graph", i.index));
    const candidates = population.filter((j) => j.index !== i.index);
    return rng
      .sampleWeighted(
        candidates,
        candidates.map((j) => followWeight(i, j)),
        i.outDegreeTarget,
      )
      .map((j) => ({ follower: i.index, followee: j.index }))
      .toSorted((a, b) => a.followee - b.followee);
  });
}

/** Nano↔nano follow-back with p = 0.25 (stream graph:recip), unless out_j would exceed 1.5 · d_j. */
function addReciprocity(
  edges: readonly Edge[],
  byIndex: ReadonlyMap<number, GraphAgent>,
  worldSeed: number,
): Edge[] {
  const rng = createRng(streamKey(worldSeed, "graph", "recip"));
  const present = new Set(edges.map((e) => edgeKey(e.follower, e.followee)));
  const out = new Map<number, number>();
  for (const e of edges) out.set(e.follower, (out.get(e.follower) ?? 0) + 1);
  const added: Edge[] = [];
  for (const e of edges.toSorted((a, b) => a.follower - b.follower || a.followee - b.followee)) {
    const i = byIndex.get(e.follower);
    const j = byIndex.get(e.followee);
    if (!i || !j || i.influenceTier !== "nano" || j.influenceTier !== "nano") continue;
    const u = rng.next();
    const key = edgeKey(j.index, i.index);
    const outJ = out.get(j.index) ?? 0;
    if (u >= GRAPH.reciprocity || present.has(key)) continue;
    if (outJ + 1 > GRAPH.reciprocityCapFactor * j.outDegreeTarget) continue;
    added.push({ follower: j.index, followee: i.index });
    present.add(key);
    out.set(j.index, outJ + 1);
  }
  return [...edges, ...added];
}

/** D9: the actor's most-affine segment = largest tag overlap (ties: larger share, then spec order). */
export function mostAffineSegment(actor: GraphAgent, segments: readonly Segment[]): string | null {
  const scored = segments.map((s, order) => ({
    id: s.id,
    order,
    share: s.share,
    overlap: s.interestTags.filter((t) => actor.actorTags.includes(t)).length,
  }));
  return (
    scored.toSorted((a, b) => b.overlap - a.overlap || b.share - a.share || a.order - b.order)[0]
      ?.id ?? null
  );
}

function actorFollows(
  population: readonly GraphAgent[],
  actors: readonly GraphAgent[],
  worldSeed: number,
  segments: readonly Segment[],
): Edge[] {
  const rng = createRng(streamKey(worldSeed, "actors"));
  const inbound = population.flatMap((p) =>
    actors.flatMap((a) => {
      const overlap =
        a.actorTags.filter((t) => p.interestTags.includes(t)).length /
        Math.max(1, a.actorTags.length);
      const prob = clamp01(a.followerShare * (GRAPH.actorBase + GRAPH.actorOverlapSlope * overlap));
      return rng.next() < prob ? [{ follower: p.index, followee: a.index }] : [];
    }),
  );
  const outbound = actors.flatMap((a) => {
    const seg = mostAffineSegment(a, segments);
    return population
      .filter((p) => p.segmentId === seg)
      .toSorted(
        (x, y) =>
          INFLUENCE_RANK[y.influenceTier] - INFLUENCE_RANK[x.influenceTier] || x.index - y.index,
      )
      .slice(0, GRAPH.actorSeedFollows)
      .map((p) => ({ follower: a.index, followee: p.index }));
  });
  return [...inbound, ...outbound];
}

/** ENGINE §5.1–5.2 in index order: population follows, nano reciprocity, actor followers and actor seed follows. */
export function buildFollowGraph(input: {
  readonly agents: readonly GraphAgent[];
  readonly worldSeed: number;
  readonly segments: readonly Segment[];
}): { edges: Edge[] } {
  const ordered = input.agents.toSorted((a, b) => a.index - b.index);
  const population = ordered.filter((a) => a.actorRole === null);
  const actors = ordered.filter((a) => a.actorRole !== null);
  const withRecip = addReciprocity(
    populationFollows(population, input.worldSeed),
    new Map(population.map((a) => [a.index, a])),
    input.worldSeed,
  );
  return {
    edges: [...withRecip, ...actorFollows(population, actors, input.worldSeed, input.segments)],
  };
}
