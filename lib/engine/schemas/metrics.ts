import { z } from "zod";

import { IsoDateTimeSchema } from "./common";

/** Scalar keys used by aggregation, predictions and charts (ENGINE.md section 13.3). */
export const SCALAR_METRIC_KEYS = [
  "awarenessRate",
  "sentimentMean",
  "sentimentSd",
  "negShare",
  "posShare",
  "intentMean",
  "intentTop2Box",
  "virality",
  "shareOfVoice.subject",
  "eiIndex",
  "engagementGini",
  "numericOnly.sentimentMean",
  "numericOnly.intentMean",
  "counts.posts",
] as const;
export const SEGMENT_METRIC_KEYS = [
  "awarenessRate",
  "sentimentMean",
  "intentMean",
  "negShare",
  "intentTop2Box",
] as const;
export const ScalarMetricKeyEnum = z.enum(SCALAR_METRIC_KEYS);
export const SegmentMetricKeyEnum = z.enum(SEGMENT_METRIC_KEYS);
export type ScalarMetricKey = z.infer<typeof ScalarMetricKeyEnum>;
export type SegmentMetricKey = z.infer<typeof SegmentMetricKeyEnum>;

const count = z.int().min(0);
const share = z.number().min(0).max(1);
const signed = z.number().min(-1).max(1);
const nullableSigned = signed.nullable();
const hist = z.array(share).length(5);
const delta = z.object({
  awarenessRate: z.number(),
  sentimentMean: z.number().nullable(),
  intentMean: z.number(),
});

export const SegmentRoundMetricsSchema = z.object({
  n: count,
  awarenessRate: share,
  sentimentMean: nullableSigned,
  intentMean: share,
  negShare: share,
  intentTop2Box: share,
  posts: count,
  deltaFromBaseline: delta,
});
export type SegmentRoundMetrics = z.infer<typeof SegmentRoundMetricsSchema>;

/** `run_rounds.metrics` (ENGINE.md section 13.3). */
export const RoundMetricsSchema = z.object({
  round: count,
  simDay: z.int(),
  simLabel: z.string().max(40),
  population: count,
  awarenessRate: share,
  sentimentMean: nullableSigned,
  sentimentSd: z.number().min(0).nullable(),
  sentimentHist: hist,
  negShare: share,
  posShare: share,
  intentMean: share,
  intentSd: z.number().min(0),
  intentHist: hist,
  intentTop2Box: share,
  stanceDiversity: z.number().min(0).nullable(),
  deltaFromBaseline: delta,
  counts: z.object({
    posts: count,
    replies: count,
    reposts: count,
    quotes: count,
    likes: count,
    follows: count,
    events: count,
    activeAgents: count,
    exposedAgents: count,
    llmCalls: count,
  }),
  virality: z.number().min(0),
  shareOfVoice: z.object({
    round: z.record(z.string(), share),
    cumulative: z.record(z.string(), share),
    mentions: z.record(z.string(), count),
  }),
  topPosts: z
    .array(
      z.object({
        postId: z.uuid(),
        seq: z.int(),
        engagement: z.number().min(0),
        authorSegmentId: z.string().nullable(),
      }),
    )
    .max(5),
  cascades: z.object({
    top: z
      .array(
        z.object({ rootPostId: z.uuid(), seq: z.int(), size: count, depth: count, breadth: count }),
      )
      .max(3),
    count,
    sizeOneShare: share,
    meanSize: z.number().min(0),
    maxSize: count,
  }),
  eiIndex: nullableSigned,
  eiEdges: z.object({ external: count, internal: count }),
  engagementGini: share,
  numericOnly: z.object({ awarenessRate: share, sentimentMean: nullableSigned, intentMean: share }),
  bySegment: z.record(z.string(), SegmentRoundMetricsSchema),
});
export type RoundMetrics = z.infer<typeof RoundMetricsSchema>;

/** Median and 10-90% band over usable replicas (ENGINE.md section 15); n = 1 has no band. */
export const BandSchema = z.object({
  median: z.number().nullable(),
  p10: z.number().nullable(),
  p90: z.number().nullable(),
  n: count,
});
export type Band = z.infer<typeof BandSchema>;

/**
 * Exhaustive band records: `z.record` over an enum requires every key. Producers must therefore
 * emit all 14 scalar keys (`ScalarBandsSchema`) and all 5 segment keys (`SegmentBandsSchema`) for
 * every round, writing the null band `{ median: null, p10: null, p90: null, n: 0 }` when no usable
 * replica has a value; a PSM result writes all four `intervals` keys (null when undefined); and
 * producers clamp and round shares into their range before validation, so float noise such as
 * 1.0000000000000002 never fails a 0..1 bound (ENGINE.md section 15).
 */
export const ScalarBandsSchema = z.record(ScalarMetricKeyEnum, BandSchema);
export const SegmentBandsSchema = z.record(SegmentMetricKeyEnum, BandSchema);
export type ScalarBands = z.infer<typeof ScalarBandsSchema>;
export type SegmentBands = z.infer<typeof SegmentBandsSchema>;

/** `run_groups.aggregate` (DATA_MODEL.md section 5). */
export const GroupAggregateSchema = z.object({
  replicasUsed: count,
  replicaIds: z.array(z.uuid()),
  byRound: z.array(
    z.object({ round: count, simDay: z.int(), n: count, metrics: ScalarBandsSchema }),
  ),
  bySegment: z.record(
    z.string(),
    z.array(z.object({ round: count, n: count, metrics: SegmentBandsSchema })),
  ),
  final: ScalarBandsSchema,
  computedAt: IsoDateTimeSchema,
});
export type GroupAggregate = z.infer<typeof GroupAggregateSchema>;
