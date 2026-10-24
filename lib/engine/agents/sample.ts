// lib/engine/agents/sample.ts
import type {
  ActorRole,
  AgentAttributes,
  AgentBaseline,
  NamedActor,
  PopulationSpec,
  Segment,
} from "@/lib/engine/schemas";

import {
  ACTIVITY_TIERS,
  GRAPH,
  SAMPLING,
  type ActivityTierName,
  type InfluenceTierName,
} from "../constants";
import { must } from "../guards";
import { clamp, clamp01 } from "../math";
import { createRng, streamKey, type Rng } from "../random";
import { slugify } from "../text";

export type SampledAgent = {
  readonly index: number;
  readonly segmentId: string | null;
  readonly actorRole: ActorRole | null;
  readonly activityTier: ActivityTierName;
  readonly influenceTier: InfluenceTierName;
  readonly attributes: AgentAttributes;
  /** Round-0 state without stance text (persona writing adds it). */
  readonly baseline: Omit<AgentBaseline, "stanceText">;
  readonly aware: boolean;
};

/** ENGINE §4.1: floor quotas, remainder to the largest fractional parts (ties: spec order). */
export function segmentQuotas(
  segments: readonly Pick<Segment, "id" | "share">[],
  n: number,
): Map<string, number> {
  const exact = segments.map((s, order) => ({ id: s.id, order, exact: s.share * n }));
  const quotas = new Map(exact.map((e) => [e.id, Math.floor(e.exact)]));
  let remaining = n - [...quotas.values()].reduce((a, b) => a + b, 0);
  const byFraction = exact.toSorted(
    (a, b) => b.exact - Math.floor(b.exact) - (a.exact - Math.floor(a.exact)) || a.order - b.order,
  );
  for (const e of byFraction) {
    if (remaining <= 0) break;
    quotas.set(e.id, (quotas.get(e.id) ?? 0) + 1);
    remaining--;
  }
  return quotas;
}

/** Segment id per population index: the quota list shuffled with stream `segment-assign`. */
export function assignSegments(
  segments: readonly Pick<Segment, "id" | "share">[],
  n: number,
  worldSeed: number,
): string[] {
  const quotas = segmentQuotas(segments, n);
  const list = segments.flatMap((s) => Array.from({ length: quotas.get(s.id) ?? 0 }, () => s.id));
  return createRng(streamKey(worldSeed, "segment-assign")).shuffle(list);
}

/** dBar(N) = clamp(round(10 · (N/60)^0.5), 6, 25) (ENGINE §5.1). */
export function meanDegree(n: number): number {
  return clamp(
    Math.round(GRAPH.degreeBase * (n / GRAPH.degreeReferenceN) ** GRAPH.degreeExponent),
    GRAPH.degreeMin,
    GRAPH.degreeMax,
  );
}

function drawPlatforms(rng: Rng, seg: Segment): AgentAttributes["platforms"] {
  const feed = clamp01(seg.platforms.feed + rng.normal(0, SAMPLING.platformNoiseSd));
  const forum = clamp01(seg.platforms.forum + rng.normal(0, SAMPLING.platformNoiseSd));
  if (feed >= SAMPLING.platformUseThreshold || forum >= SAMPLING.platformUseThreshold)
    return { feed, forum };
  return feed >= forum
    ? { feed: SAMPLING.platformFloor, forum }
    : { feed, forum: SAMPLING.platformFloor };
}

function drawTiers(
  rng: Rng,
  seg: Segment,
): { activityTier: ActivityTierName; influenceTier: InfluenceTierName } {
  const sampled: ActivityTierName =
    ACTIVITY_TIERS[rng.weighted(SAMPLING.activityShares)] ?? "lurker";
  const u = rng.next();
  const share = seg.influencerShare;
  const influenceTier: InfluenceTierName =
    u < share * SAMPLING.macroFraction ? "macro" : u < share ? "micro" : "nano";
  const promoted = influenceTier === "macro" && (sampled === "lurker" || sampled === "occasional");
  return { activityTier: promoted ? "regular" : sampled, influenceTier };
}

function drawOcean(rng: Rng, skeptic: boolean): AgentAttributes["ocean"] {
  const draw = (mu: number): number =>
    clamp(rng.normal(mu, SAMPLING.oceanSd), SAMPLING.oceanMin, SAMPLING.oceanMax);
  const o = draw(skeptic ? SAMPLING.skepticOpenness : 0.5);
  const c = draw(0.5);
  const e = draw(0.5);
  const a = draw(skeptic ? SAMPLING.skepticAgreeableness : 0.5);
  const n = draw(0.5);
  return { o, c, e, a, n };
}

function drawLambda(rng: Rng, skeptic: boolean, heavy: boolean, openness: number): number {
  const base =
    (skeptic ? SAMPLING.lambdaSkeptic : SAMPLING.lambdaOther) +
    (heavy ? SAMPLING.lambdaHeavyBonus : 0);
  return clamp(
    base + SAMPLING.lambdaOpennessSlope * (0.5 - openness) + rng.normal(0, SAMPLING.lambdaNoiseSd),
    SAMPLING.lambdaMin,
    SAMPLING.lambdaMax,
  );
}

function drawStance(
  rng: Rng,
  seg: Segment,
  lambda: number,
): SampledAgent["baseline"] & { aware: boolean } {
  const aware = rng.bernoulli(seg.baseline.awareness);
  const u = rng.next();
  const awareness = aware ? 0.5 + 0.5 * u : 0.25 * u;
  const sentiment = clamp(seg.baseline.sentiment + rng.normal(0, SAMPLING.sentimentNoiseSd), -1, 1);
  const intent =
    clamp01(seg.baseline.intent + rng.normal(0, SAMPLING.intentNoiseSd)) *
    (aware ? 1 : SAMPLING.unawareIntentFactor);
  const confidence = clamp01(
    SAMPLING.confidenceBase +
      SAMPLING.confidenceLambdaSlope * lambda +
      rng.normal(0, SAMPLING.confidenceNoiseSd),
  );
  return { aware, awareness, sentiment, intent, confidence };
}

function drawAffinities(
  rng: Rng,
  competitors: readonly string[],
  sentiment: number,
): Record<string, number> {
  const out: Record<string, number> = { subject: sentiment };
  for (const name of competitors)
    out[slugify(name)] = clamp(
      rng.normal(SAMPLING.competitorAffinityMean, SAMPLING.competitorAffinitySd),
      -1,
      1,
    );
  return out;
}

function drawOutDegree(rng: Rng, n: number, tier: ActivityTierName): number {
  const raw = meanDegree(n) * GRAPH.tierFactor[tier] * Math.exp(rng.normal(0, GRAPH.degreeNoiseSd));
  return clamp(Math.round(raw), GRAPH.minOutDegree, Math.min(n - 1, GRAPH.maxOutDegree));
}

/** Rows 1–15 and 18 of ENGINE §4.2 from stream `agent:{i}`, in the documented draw order. */
export function sampleAgent(input: {
  readonly competitors: readonly string[];
  readonly segment: Segment;
  readonly index: number;
  readonly n: number;
  readonly worldSeed: number;
  readonly communities: readonly string[];
}): SampledAgent {
  const seg = input.segment;
  const rng = createRng(streamKey(input.worldSeed, "agent", input.index));
  const age = rng.int(seg.demographics.ageRange[0], seg.demographics.ageRange[1]);
  const region = rng.pick(seg.demographics.regions);
  const experience =
    SAMPLING.experience[rng.weighted(SAMPLING.experience.map(([, w]) => w))]?.[0] ?? "intermediate";
  const platforms = drawPlatforms(rng, seg);
  const tiers = drawTiers(rng, seg);
  const ocean = drawOcean(rng, seg.isSkeptic);
  const stubbornness = drawLambda(rng, seg.isSkeptic, tiers.activityTier === "heavy", ocean.o);
  const priceSensitivity = clamp(
    Math.round(seg.priceSensitivity + rng.normal(0, SAMPLING.priceNoiseSd)),
    1,
    5,
  ) as AgentAttributes["priceSensitivity"];
  const { aware, ...baseline } = drawStance(rng, seg, stubbornness);
  const brandAffinity = drawAffinities(rng, input.competitors, baseline.sentiment);
  const outDegreeTarget = drawOutDegree(rng, input.n, tiers.activityTier);
  const attributes: AgentAttributes = {
    segmentId: seg.id,
    isSkeptic: seg.isSkeptic,
    age,
    region,
    incomeBand: seg.demographics.incomeBand,
    experience,
    platforms,
    ocean,
    stubbornness,
    priceSensitivity,
    brandAffinity,
    communities: [...input.communities],
    interestTags: seg.interestTags.slice(0, SAMPLING.maxInterestTags),
    outDegreeTarget,
  };
  return {
    index: input.index,
    segmentId: seg.id,
    actorRole: null,
    ...tiers,
    attributes,
    baseline,
    aware,
  };
}

/** Row 16: 1 + bernoulli(0.5) + bernoulli(0.25) communities, weighted picks without replacement (stream communities:{i}). */
export function sampleCommunities(input: {
  readonly worldSeed: number;
  readonly index: number;
  readonly segment: Segment;
  readonly communities: PopulationSpec["communities"];
}): string[] {
  const rng = createRng(streamKey(input.worldSeed, "communities", input.index));
  const count = Math.min(
    input.communities.length,
    1 + (rng.bernoulli(0.5) ? 1 : 0) + (rng.bernoulli(0.25) ? 1 : 0),
  );
  const weights = input.communities.map(
    (c) =>
      (c.segmentAffinity[input.segment.id] ?? 0) +
      0.1 * c.topicTags.filter((t) => input.segment.interestTags.includes(t)).length +
      0.05,
  );
  return rng.sampleWeighted(
    input.communities.map((c) => c.slug),
    weights,
    count,
  );
}

const MACRO_ACTORS: ReadonlySet<ActorRole> = new Set([
  "brand",
  "competitor",
  "media",
  "reviewer",
  "athlete",
  "governing_body",
]);
/** Exported for the cost estimate (T2.8a), which models actors before a world exists. */
export const HEAVY_ACTORS: ReadonlySet<ActorRole> = new Set([
  "brand",
  "competitor",
  "media",
  "reviewer",
  "athlete",
]);
const ACTOR_TAG_PADDING = ["news", "community", "general"];

/** Named actors (ENGINE §4.2; plan decision D9): fixed attributes from the spec, member of the first 3 communities. */
export function actorAgent(input: {
  readonly actor: NamedActor;
  readonly index: number;
  readonly spec: PopulationSpec;
}): SampledAgent {
  const { actor, spec } = input;
  const tags = [
    ...new Set([...spec.communities.flatMap((c) => c.topicTags), ...ACTOR_TAG_PADDING]),
  ].slice(0, SAMPLING.maxInterestTags);
  return {
    index: input.index,
    segmentId: null,
    actorRole: actor.role,
    aware: true,
    activityTier: HEAVY_ACTORS.has(actor.role) ? "heavy" : "regular",
    influenceTier: MACRO_ACTORS.has(actor.role) ? "macro" : "micro",
    attributes: {
      segmentId: null,
      isSkeptic: false,
      age: 40,
      region: "national",
      incomeBand: "middle",
      experience: "expert",
      platforms: { ...actor.platforms },
      ocean: { o: 0.5, c: 0.5, e: 0.5, a: 0.5, n: 0.5 },
      stubbornness: SAMPLING.actorLambda,
      priceSensitivity: 3,
      brandAffinity: { subject: actor.stance },
      // At most 3 communities per agent (AgentAttributesSchema): the first ones in spec order (ENGINE §4.2).
      communities: spec.communities.slice(0, GRAPH.maxCommunitiesPerAgent).map((c) => c.slug),
      interestTags: tags,
      outDegreeTarget: GRAPH.actorSeedFollows,
    },
    baseline: { awareness: 1, sentiment: actor.stance, intent: 0, confidence: 0.7 },
  };
}

/** Population indices 0..N−1 are sampled; N..N+A−1 are the spec's named actors in order. */
export function sampleWorldAgents(input: {
  readonly spec: PopulationSpec;
  readonly n: number;
  readonly worldSeed: number;
  readonly indices: readonly number[];
}): SampledAgent[] {
  const assignment = assignSegments(input.spec.segments, input.n, input.worldSeed);
  return input.indices.map((index) => {
    if (index >= input.n)
      return actorAgent({
        actor: must(input.spec.namedActors[index - input.n], `Actor ${index}`),
        index,
        spec: input.spec,
      });
    const segment = must(
      input.spec.segments.find((s) => s.id === assignment[index]),
      `Segment of agent ${index}`,
    );
    const communities = sampleCommunities({
      worldSeed: input.worldSeed,
      index,
      segment,
      communities: input.spec.communities,
    });
    return sampleAgent({
      competitors: input.spec.competitors,
      segment,
      index,
      n: input.n,
      worldSeed: input.worldSeed,
      communities,
    });
  });
}
