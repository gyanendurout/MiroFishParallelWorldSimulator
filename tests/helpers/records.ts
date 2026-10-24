// tests/helpers/records.ts — complete record objects for unit tests (TESTING §5: overrides spread, never mutated)
import type {
  AgentRecord,
  AgentStateRecord,
  ExposureRecord,
  PostRecord,
  ReactionRecord,
} from "@/lib/db/repositories";
import type { RoundMetrics } from "@/lib/engine/schemas";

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
