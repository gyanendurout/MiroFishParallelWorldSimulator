// tests/helpers/records.ts — complete record objects for unit tests (TESTING §5: overrides spread, never mutated)
import type {
  AgentRecord,
  AgentStateRecord,
  ExposureRecord,
  PostRecord,
  ReactionRecord,
} from "@/lib/db/repositories";
import type { EvidencePack, RoundMetrics } from "@/lib/engine/schemas";

const AT = new Date("2026-10-18T12:00:00.000Z");

export function agentRecord(
  over: Partial<AgentRecord> & Pick<AgentRecord, "id" | "index">,
): AgentRecord {
  return {
    worldId: "w",
    segmentId: "IMP",
    actorRole: null,
    name: `Agent ${over.index}`,
    handle: `@agent${over.index}`,
    activityTier: "regular",
    influenceTier: "nano",
    attributes: {
      segmentId: over.segmentId === undefined ? "IMP" : over.segmentId,
      isSkeptic: false,
      age: 40,
      region: "Southwest",
      incomeBand: "middle",
      experience: "intermediate",
      platforms: { feed: 0.6, forum: 0.5 },
      ocean: { o: 0.5, c: 0.5, e: 0.5, a: 0.5, n: 0.5 },
      stubbornness: 0.4,
      priceSensitivity: 3,
      brandAffinity: { subject: 0 },
      communities: ["gear-talk"],
      interestTags: ["gear", "reviews", "spin"],
      outDegreeTarget: 8,
    },
    persona: {
      bio: "bio",
      voice: { tone: "plain", verbosity: "medium", emoji: "none", slang: [] },
      interests: ["gear"],
      changeMyMind: "proof",
      stanceText: "Curious.",
    },
    baseline: {
      awareness: 0.2,
      sentiment: 0.1,
      intent: 0.2,
      confidence: 0.5,
      stanceText: "Curious.",
    },
    systemPrompt: "## The simulated world\nA\n\n## Who you are\nB",
    systemPromptHash: "h",
    promptTokens: 600,
    seed: 1,
    model: "mock",
    promptVersion: "persona@1",
    createdAt: AT,
    ...over,
  };
}

export function postRecord(over: Partial<PostRecord> & Pick<PostRecord, "id" | "seq">): PostRecord {
  return {
    worldId: "w",
    runId: "run",
    round: 1,
    simMinute: 600,
    platform: "feed",
    kind: "post",
    communitySlug: null,
    authorAgentId: null,
    authorLabel: null,
    authorSegmentId: null,
    runEventId: null,
    parentPostId: null,
    rootPostId: null,
    quotedPostId: null,
    originPostId: null,
    title: null,
    content: `post ${over.seq}`,
    sentiment: 0,
    topics: [],
    mentionsSubject: false,
    brandMentions: [],
    authorIntent: null,
    likeCount: 0,
    baseLikeCount: 0,
    replyCount: 0,
    repostCount: 0,
    quoteCount: 0,
    exposureCount: 0,
    engagement: 0,
    hotScore: null,
    createdAt: AT,
    ...over,
  };
}

export function exposureRecord(
  over: Partial<ExposureRecord> & Pick<ExposureRecord, "agentId" | "round">,
): ExposureRecord {
  return {
    runId: "run",
    postIds: [],
    threadIds: [],
    seenReplyIds: [],
    subjectExposed: false,
    subjectItemCount: 0,
    newItemCount: 0,
    createdAt: AT,
    ...over,
  };
}

export function reactionRecord(
  over: Partial<ReactionRecord> & Pick<ReactionRecord, "postId" | "agentId">,
): ReactionRecord {
  return {
    id: `like-${over.postId}-${over.agentId}`,
    runId: "run",
    round: 1,
    kind: "like",
    createdAt: AT,
    ...over,
  };
}

export function stateRecord(
  over: Partial<AgentStateRecord> & Pick<AgentStateRecord, "agentId" | "round">,
): AgentStateRecord {
  return {
    runId: "run",
    awareness: 0.2,
    sentiment: 0.1,
    intent: 0.2,
    confidence: 0.5,
    stanceText: "Curious.",
    aware: false,
    evidence: null,
    llmAwareness: null,
    llmSentiment: null,
    llmIntent: null,
    fjSentiment: null,
    fjIntent: null,
    shadowAwareness: 0.2,
    shadowSentiment: 0.1,
    shadowIntent: 0.2,
    active: false,
    exposed: false,
    lastActiveRound: null,
    activeTurns: 0,
    turnStatus: null,
    innerThought: null,
    memoryNote: null,
    memorySummary: null,
    createdAt: AT,
    ...over,
  };
}


/** A complete RoundMetrics with neutral values (overrides spread). */
export function roundMetrics(over: Partial<RoundMetrics> & Pick<RoundMetrics, "round">): RoundMetrics {
  const delta = { awarenessRate: 0, sentimentMean: 0, intentMean: 0 };
  return {
    simDay: 1, simLabel: "Day 1 · 09:00", population: 10, awarenessRate: 0.5, sentimentMean: 0, sentimentSd: 0.2, sentimentHist: [0, 0, 1, 0, 0], negShare: 0, posShare: 0,
    intentMean: 0.3, intentSd: 0.1, intentHist: [0, 1, 0, 0, 0], intentTop2Box: 0, stanceDiversity: 0.2, deltaFromBaseline: delta,
    counts: { posts: 0, replies: 0, reposts: 0, quotes: 0, likes: 0, follows: 0, events: 0, activeAgents: 0, exposedAgents: 0, llmCalls: 0 }, virality: 0,
    shareOfVoice: { round: { subject: 0 }, cumulative: { subject: 0 }, mentions: { subject: 0 } }, topPosts: [],
    cascades: { top: [], count: 0, sizeOneShare: 0, meanSize: 0, maxSize: 0 }, eiIndex: null, eiEdges: { external: 0, internal: 0 }, engagementGini: 0,
    numericOnly: { awarenessRate: 0.5, sentimentMean: 0, intentMean: 0.3 },
    bySegment: { A: { n: 5, awarenessRate: 0.5, sentimentMean: 0, intentMean: 0.3, negShare: 0, intentTop2Box: 0, posts: 0, deltaFromBaseline: delta } },
    ...over,
  };
}

const band = (median: number) => ({ median, p10: median - 0.02, p90: median + 0.02, n: 3 });
const uuid = (n: number): string => `00000000-0000-7000-8000-${String(n).padStart(12, "0")}`;

/** A small, complete EvidencePack: groups A and B, 12 posts (P1–P12), one narrative (N1), one PSM panel (I1). */
export function evidencePack(over: Partial<EvidencePack> = {}): EvidencePack {
  const finals = (shift: number) => ({
    awarenessRate: band(0.8), sentimentMean: band(0.1 + shift), sentimentSd: band(0.3), negShare: band(0.2), posShare: band(0.4), intentMean: band(0.3 + shift), intentTop2Box: band(0.2),
    virality: band(0.1), "shareOfVoice.subject": band(0.5), eiIndex: band(0), engagementGini: band(0.4), "numericOnly.sentimentMean": band(0.05), "numericOnly.intentMean": band(0.25), "counts.posts": band(6),
  });
  const series = (letter: "A" | "B", metric: string) => ({ metric, letter, points: [0, 1, 2].map((round) => ({ round, simDay: 1, ...band(0.3 + round / 100) })) });
  return {
    version: 1, hash: "h",
    scenario: { question: "Is a $249 price supportable for the Kestrel Apex Foam paddle?", template: "launch_pricing_memo", subject: { name: "Kestrel Apex Foam", aliases: ["Apex Foam"] }, competitors: ["Leader Flagship"], worldBrief: "A brief." },
    groups: (["A", "B"] as const).map((letter, i) => ({ letter, runGroupId: uuid(100 + i), label: letter === "A" ? "$249" : "$299", variables: { price: 249 + 50 * i }, worldId: uuid(99), baseSeed: 1000, replicasUsed: 3, runIds: [uuid(200 + i)], paired: true, preset: "custom", schedule: { rounds: 2, days: 1 }, agents: 12, events: [] })),
    series: Object.fromEntries([["A:intentMean", series("A", "intentMean")], ["B:intentMean", series("B", "intentMean")], ["A:intentMean:IMP", { ...series("A", "intentMean"), segmentId: "IMP" }],
      ...[0, 1, 2, 3, 4].map((bin) => [`A:hist:sentiment:${bin}`, series("A", `hist:sentiment:${bin}`)] as const), ["A:sov:subject", series("A", "sov:subject")], ["A:sov:leader-flagship", series("A", "sov:leader-flagship")]]),
    finals: { A: finals(0), B: finals(0.05) }, segmentFinals: { A: { IMP: { awarenessRate: band(0.9), sentimentMean: band(0.2), intentMean: band(0.4), negShare: band(0.1), intentTop2Box: band(0.3) } } },
    lifts: [{ metric: "intentMean", variant: "B", kind: "ratio", median: 0.12, p10: 0.05, p90: 0.2, n: 3, classification: "clear_gain", paired: true }],
    segments: [{ id: "IMP", name: "Improvers", share: 0.5, isSkeptic: false, description: "Serious recreational improvers." }],
    narratives: [{ ref: "N1", letter: "A", round: 2, kind: "narrative", title: "Grit wear worries", summary: "Players doubt the grit lasts a season.", stance: "negative", segmentsDriving: ["IMP"], momentum: "rising", share: 0.3, postRefs: ["P1"] }],
    posts: Array.from({ length: 12 }, (_, i) => ({
      ref: `P${i + 1}`, postId: uuid(i + 1), letter: "A" as const, replica: 0, round: 1 + (i % 2), simLabel: "Day 1 · 10:00", platform: "feed" as const, kind: "post" as const,
      authorHandle: `@agent${i}`, authorSegmentId: "IMP", actorRole: null, content: `Post ${i + 1}: the grit on this paddle wore down after two weeks of play, honestly.`, sentiment: -0.2, engagement: 12 - i, topics: ["grit"],
    })),
    cascades: [], panels: [{ ref: "I1", interviewId: uuid(300), title: "Price panel", n: 12, questions: [], psm: { n: 12, excluded: 0, pmc: 200, opp: 220, ipp: 240, pme: 280, curves: [199, 249, 299].map((price, k) => ({ price, tooCheap: 0.6 - 0.2 * k, bargain: 0.7 - 0.2 * k, gettingExpensive: 0.2 + 0.3 * k, tooExpensive: 0.1 + 0.3 * k })), intervals: { pmc: null, opp: null, ipp: null, pme: null }, bySegment: {}, warning: "too_few_answers" } }],
    facts: [{ ref: "F1", statement: "Kestrel Apex Foam launches at $249.", quote: "launches at $249" }], cost: { simulationUsd: 0, perGroup: { A: 0, B: 0 }, llmCalls: 10 }, verdictInputs: null,
    stats: { posts: 12, rounds: 2, replicas: 3, narratives: 1, interviews: 1, eligibleQuotes: 12 },
    ...over,
  };
}
