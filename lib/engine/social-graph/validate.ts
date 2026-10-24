// lib/engine/social-graph/validate.ts
import type { Community, WorldStats } from "@/lib/engine/schemas";

import { meanDegree } from "../agents/sample";
import { GRAPH } from "../constants";
import { gini } from "../metrics/gini";
import { createRng, streamKey } from "../random";
import { edgeKey, type Edge, type GraphAgent } from "./build";

/** Attempts per missing edge before a repair gives up (a pool of one peer can only yield one edge). */
const REPAIR_TRIES = 50;

const median = (xs: readonly number[]): number => {
  const s = xs.toSorted((a, b) => a - b);
  if (s.length === 0) return 0;
  const mid = Math.floor(s.length / 2);
  return s.length % 2 === 1 ? (s[mid] ?? 0) : ((s[mid - 1] ?? 0) + (s[mid] ?? 0)) / 2;
};

const countBy = (edges: readonly Edge[], side: keyof Edge): Map<number, number> => {
  const counts = new Map<number, number>();
  for (const e of edges) counts.set(e[side], (counts.get(e[side]) ?? 0) + 1);
  return counts;
};

/** Rule 1: non-lurker population agents get out ≥ 2 and in ≥ 1, from random same-segment agents (stream graph:repair). */
export function repairIsolates(input: {
  readonly edges: readonly Edge[];
  readonly agents: readonly GraphAgent[];
  readonly worldSeed: number;
}): { edges: Edge[]; repairedIsolates: number } {
  const rng = createRng(streamKey(input.worldSeed, "graph", "repair"));
  const edges = [...input.edges];
  const has = new Set(edges.map((e) => edgeKey(e.follower, e.followee)));
  const out = countBy(edges, "follower");
  const inn = countBy(edges, "followee");
  const add = (f: number, t: number): void => {
    if (has.has(edgeKey(f, t))) return;
    edges.push({ follower: f, followee: t });
    has.add(edgeKey(f, t));
    out.set(f, (out.get(f) ?? 0) + 1);
    inn.set(t, (inn.get(t) ?? 0) + 1);
  };
  const population = input.agents
    .filter((a) => a.actorRole === null)
    .toSorted((a, b) => a.index - b.index);
  let repaired = 0;
  for (const a of population.filter((x) => x.activityTier !== "lurker")) {
    const peers = population.filter((p) => p.index !== a.index && p.segmentId === a.segmentId);
    const pool = peers.length > 0 ? peers : population.filter((p) => p.index !== a.index);
    if (pool.length === 0) continue;
    const before = edges.length;
    for (let t = 0; (out.get(a.index) ?? 0) < GRAPH.minOutDegree && t < REPAIR_TRIES; t++)
      add(a.index, rng.pick(pool).index);
    for (let t = 0; (inn.get(a.index) ?? 0) < 1 && t < REPAIR_TRIES; t++)
      add(rng.pick(pool).index, a.index);
    if (edges.length > before) repaired++;
  }
  return { edges, repairedIsolates: repaired };
}

/** Rule 4 (plan decision D7): communities below 3 members take the highest-affinity agents that have < 3 communities. */
export function repairCommunities(input: {
  readonly agents: readonly GraphAgent[];
  readonly communities: readonly Community[];
}): { agents: GraphAgent[]; added: number } {
  let agents: GraphAgent[] = input.agents.map((a) => ({ ...a, communities: [...a.communities] }));
  let added = 0;
  for (const c of input.communities) {
    const affinity = (a: GraphAgent): number => c.segmentAffinity[a.segmentId ?? ""] ?? 0;
    const members = agents.filter(
      (a) => a.actorRole === null && a.communities.includes(c.slug),
    ).length;
    const chosen = agents
      .filter(
        (a) =>
          a.actorRole === null &&
          !a.communities.includes(c.slug) &&
          a.communities.length < GRAPH.maxCommunitiesPerAgent,
      )
      .toSorted((x, y) => affinity(y) - affinity(x) || x.index - y.index)
      .slice(0, Math.max(0, GRAPH.minCommunityMembers - members))
      .map((a) => a.index);
    added += chosen.length;
    agents = agents.map((a) =>
      chosen.includes(a.index) ? { ...a, communities: [...a.communities, c.slug] } : a,
    );
  }
  return { agents, added };
}

/** worlds.stats.graph plus the rule 2–3 warnings. */
export function graphStats(input: {
  readonly edges: readonly Edge[];
  readonly agents: readonly GraphAgent[];
  readonly repairedIsolates: number;
  readonly n: number;
}): { graph: WorldStats["graph"]; warnings: string[] } {
  const population = input.agents.filter((a) => a.actorRole === null);
  const outCounts = countBy(input.edges, "follower");
  const inCounts = countBy(input.edges, "followee");
  const inOf = (i: number): number => inCounts.get(i) ?? 0;
  const outs = population.map((a) => outCounts.get(a.index) ?? 0);
  const ins = input.agents.map((a) => inOf(a.index));
  const dBar = meanDegree(input.n);
  const medianOut = median(outs);
  const inTier = (tier: string): number =>
    median(population.filter((a) => a.influenceTier === tier).map((a) => inOf(a.index)));
  const outsideBand =
    medianOut < GRAPH.degreeBandLow * dBar || medianOut > GRAPH.degreeBandHigh * dBar;
  const macroLow =
    population.some((a) => a.influenceTier === "macro") && inTier("macro") <= inTier("nano");
  const warnings = [
    ...(outsideBand ? ["median_out_degree_outside_band"] : []),
    ...(macroLow ? ["macro_in_degree_not_higher"] : []),
  ];
  return {
    graph: {
      edges: input.edges.length,
      meanOutDegree: outs.reduce((s, x) => s + x, 0) / Math.max(1, outs.length),
      medianOutDegree: medianOut,
      maxInDegree: Math.max(0, ...ins),
      inDegreeGini: gini(ins),
      repairedIsolates: input.repairedIsolates,
    },
    warnings,
  };
}
