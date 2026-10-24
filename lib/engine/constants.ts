// lib/engine/constants.ts
/** Behaviour constants (ENGINE §20). Code-only: change with a reviewed commit and a prompt/engine version bump. */
import {
  ACTIVITY_TIERS,
  INFLUENCE_TIERS,
  type ActivityTier,
  type InfluenceTier,
} from "@/lib/engine/schemas/enums";
import { FIRST_ROUND_START_MINUTE } from "@/lib/templates";

/** The tier lists are the schema enums (T1.2a); the engine keeps its historical aliases. */
export { ACTIVITY_TIERS, INFLUENCE_TIERS };
export type ActivityTierName = ActivityTier;
export type InfluenceTierName = InfluenceTier;

export const SAMPLING = {
  experience: [
    ["newcomer", 0.25],
    ["intermediate", 0.35],
    ["experienced", 0.3],
    ["expert", 0.1],
  ],
  activityShares: [0.5, 0.3, 0.15, 0.05], // ACTIVITY_TIERS order
  macroFraction: 0.2,
  platformNoiseSd: 0.15,
  platformUseThreshold: 0.15,
  platformFloor: 0.3,
  oceanSd: 0.15,
  oceanMin: 0.02,
  oceanMax: 0.98,
  skepticAgreeableness: 0.4,
  skepticOpenness: 0.45,
  lambdaMin: 0.1,
  lambdaMax: 0.9,
  lambdaSkeptic: 0.55,
  lambdaOther: 0.4,
  lambdaHeavyBonus: 0.05,
  lambdaOpennessSlope: 0.3,
  lambdaNoiseSd: 0.08,
  priceNoiseSd: 0.7,
  sentimentNoiseSd: 0.25,
  intentNoiseSd: 0.15,
  unawareIntentFactor: 0.5,
  confidenceBase: 0.3,
  confidenceLambdaSlope: 0.5,
  confidenceNoiseSd: 0.05,
  competitorAffinityMean: 0.1,
  competitorAffinitySd: 0.3,
  maxInterestTags: 8,
  actorLambda: 0.8,
} as const;

export const GRAPH = {
  degreeBase: 10,
  degreeExponent: 0.5,
  degreeReferenceN: 60,
  degreeMin: 6,
  degreeMax: 25,
  degreeNoiseSd: 0.35,
  minOutDegree: 2,
  maxOutDegree: 60,
  tierFactor: { lurker: 0.6, occasional: 0.9, regular: 1.3, heavy: 1.8 },
  randomWeight: 0.2,
  homophilyWeight: 3.0,
  communityWeight: 1.5,
  preferentialAttachment: { nano: 1, micro: 4, macro: 12 },
  activeAuthorBonus: 0.5,
  reciprocity: 0.25,
  reciprocityCapFactor: 1.5,
  actorBase: 0.6,
  actorOverlapSlope: 0.8,
  actorSeedFollows: 5,
  minCommunityMembers: 3,
  maxCommunitiesPerAgent: 3,
  degreeBandLow: 0.7,
  degreeBandHigh: 1.3,
} as const;

export const TIER_BASE = { heavy: 0.9, regular: 0.55, occasional: 0.25, lurker: 0.08 } as const;
export const ACTIVATION = {
  mentionBoost: 0.5,
  idleForcingRounds: 6,
  maxProbability: 0.98,
  batchSize: 20,
} as const;

export const FEED = {
  size: 8,
  inNetworkSlots: 4,
  perAuthorCap: 2,
  weights: { recency: 0.35, engagement: 0.25, affinity: 0.25, relevance: 0.15 },
  affinity: { follows: 0.5, segment: 0.2, community: 0.2, interacted: 0.1 },
  relevance: { subject: 0.6, topics: 0.4 },
  // The recency half-life is FEED_HALF_LIFE_HOURS (env, read as ctx.limits.feedHalfLifeHours).
  maxAgeHours: 48,
  threadMaxAgeHours: 72,
  threadReplyWindowHours: 48,
  forumThreads: 5,
  repliesPerThread: 2,
  hotDivisorSeconds: 45000,
} as const;
export const ENGAGEMENT_WEIGHTS = { like: 1, reply: 2, repost: 3, quote: 3 } as const;
export const INFLUENCE_WEIGHT = { nano: 1.0, micro: 1.6, macro: 2.5 } as const;
export const ACTOR_INFLUENCE_WEIGHT = {
  media: 2.5,
  reviewer: 2.5,
  athlete: 2.5,
  governing_body: 2.5,
  brand: 2.0,
  competitor: 2.0,
  forum_regular: 1.6,
  retailer: 1.4,
  customer_service: 1.2,
} as const;
export const NARRATOR_INFLUENCE_WEIGHT = 2.0;

export const OPINION = {
  beta: 0.3,
  epsilonSentiment: 0.6,
  epsilonIntent: 0.3,
  alpha: 0.6,
  kappa: 0.5,
  awareThreshold: 0.5,
  eventIntentSlope: 0.15,
} as const;
export const DRIFT = {
  sentimentBase: 0.1,
  sentimentPerEvidence: 0.15,
  intentBase: 0.05,
  intentPerEvidence: 0.075,
  againstEvidenceLimit: 0.05,
} as const;
export const TURN = {
  feedMaxChars: 280,
  forumMaxChars: 800,
  maxTitleChars: 120,
  maxActions: 3,
  cutWindow: 20,
  maxTopics: 5,
  maxTopicChars: 32,
  promptItemChars: 180,
  maxShownItems: 8,
  maxRepliesToMe: 2,
  inputBudgetTokens: 1800,
} as const;
export const MEMORY = {
  exposures: 6,
  ownActions: 3,
  interactions: 5,
  summaryWords: 120,
  refreshEvery: 5,
  maxRefreshesPerBatch: 5,
  gistChars: 100,
  interactionChars: 60,
  notesForSummary: 5,
} as const;
export const NARRATIVES = {
  every: 4,
  maxNarratives: 5,
  maxRisks: 3,
  windowRounds: 4,
  topPosts: 60,
  sampledPosts: 20,
  maxRefs: 5,
  maxSegments: 3,
  probabilityValue: { low: 0.15, medium: 0.4, high: 0.7 },
  proximityDays: { immediate: 1, near: 3, later: 7 },
} as const;
export const BAND = { low: 0.1, high: 0.9 } as const;
export const VERDICT = {
  noGoSentiment: -0.2,
  noGoNegShare: 0.4,
  noGoIntentDelta: -0.05,
  goSentiment: 0.15,
  goNegShare: 0.2,
  goIntentDelta: 0.05,
  goMinReplicas: 3,
  redSegmentSentiment: -0.25,
  redSegmentNegShare: 0.5,
  redSegmentMinShare: 0.1,
  goodSegmentIntentRise: 0.1,
  risingNegativeShare: 0.2,
} as const;
export const REPORT = {
  minValidatedQuotes: 10,
  eligibleQuoteMinChars: 40,
  topUpQuoteChars: 200,
  maxPackPosts: 120,
  topPostsPerRound: 6,
  extremePosts: 10,
  topFacts: 15,
  maxCharts: 3,
  maxEvidence: 12,
  maxBodyChars: 6000,
} as const;
export const PSM = { gridStep: 1, bootstrap: 200, minRespondents: 30 } as const;
export const POPULATION = {
  minSegments: 4,
  maxSegments: 8,
  minShare: 0.02,
  maxShare: 0.6,
  skepticSentiment: -0.25,
  skepticFlagSentiment: -0.15,
  skepticMinShare: 0.1,
  unreleasedAwarenessCap: 0.6,
  publicAwarenessCap: 0.95,
  minPlatformSum: 0.2,
  defaultFeed: 0.5,
  minCommunities: 3,
  maxCommunities: 6,
  minAffinity: 0.3,
  maxActors: 12,
  briefMinWords: 150,
  briefMaxWords: 300,
} as const;
export const SEED_POSTS = { share: 0.25, min: 10, max: 75, batchSize: 10, likesScale: 5 } as const;
export const PERSONA = { batchSize: 10, agentsPerStep: 50, bioMaxWords: 90 } as const;
export const SALIENCE_TYPE_WEIGHT = {
  brand: 1.5,
  product: 1.5,
  organization: 1.2,
  community: 1.2,
  event: 1.1,
  policy: 1.1,
  person: 1.0,
  concept: 0.9,
  metric: 0.8,
  place: 0.7,
} as const;
export const MERGE = {
  autoThreshold: 0.9,
  askThreshold: 0.6,
  maxPairs: 200,
  pairsPerCall: 40,
  chunksPerStep: 8,
  /** Aliases kept per merged entity, most frequent first (ENGINE §2.3 step 4). */
  maxAliases: 12,
} as const;
export const SIM_CLOCK = {
  firstRoundStartMinute: FIRST_ROUND_START_MINUTE,
  minutesPerDay: 1440,
} as const;
