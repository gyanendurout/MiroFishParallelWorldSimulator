import { z } from "zod";

import { WorldVarsSchema } from "./common";
import {
  ActorRoleEnum,
  NarrativeKindEnum,
  NarrativeMomentumEnum,
  NarrativeStanceEnum,
  PlatformEnum,
  PostKindEnum,
  ReportTemplateEnum,
  VariantLetterEnum,
} from "./enums";
import { BandSchema, ScalarBandsSchema, SegmentBandsSchema } from "./metrics";
import { RiskAssessmentSchema } from "./narrative";

/** `reports.evidence_pack` (ENGINE.md section 17.1): everything a report section may cite. */
const count = z.int().min(0);
const Letter = VariantLetterEnum;

const GroupSchema = z.object({
  letter: Letter,
  runGroupId: z.uuid(),
  label: z.string(),
  variables: WorldVarsSchema,
  worldId: z.uuid(),
  baseSeed: z.int(),
  replicasUsed: count,
  runIds: z.array(z.uuid()),
  paired: z.boolean(),
  preset: z.string(),
  schedule: z.object({ rounds: count, days: count }),
  agents: count,
  events: z.array(
    z.object({
      ordinal: count,
      simLabel: z.string(),
      title: z.string(),
      authorKind: z.string(),
      variables: WorldVarsSchema,
    }),
  ),
});

const SeriesSchema = z.object({
  metric: z.string(),
  letter: Letter,
  segmentId: z.string().optional(),
  points: z.array(
    z.object({
      round: count,
      simDay: z.int(),
      median: z.number().nullable(),
      p10: z.number().nullable(),
      p90: z.number().nullable(),
      n: count,
    }),
  ),
});

export const LiftSchema = z.object({
  metric: z.string(),
  variant: Letter,
  kind: z.enum(["ratio", "delta"]),
  median: z.number().nullable(),
  p10: z.number().nullable(),
  p90: z.number().nullable(),
  n: count,
  classification: z.enum(["clear_gain", "clear_loss", "no_clear_difference"]),
  paired: z.boolean(),
});
export type Lift = z.infer<typeof LiftSchema>;

export const PackPostSchema = z.object({
  ref: z.string().regex(/^P\d+$/),
  postId: z.uuid(),
  letter: Letter,
  replica: count,
  round: count,
  simLabel: z.string(),
  platform: PlatformEnum,
  kind: PostKindEnum,
  authorHandle: z.string().nullable(),
  authorSegmentId: z.string().nullable(),
  actorRole: ActorRoleEnum.nullable(),
  content: z.string(),
  sentiment: z.number(),
  engagement: z.number().min(0),
  topics: z.array(z.string()),
});
export type PackPost = z.infer<typeof PackPostSchema>;

export const VerdictInputsSchema = z.object({
  evaluatedLetter: Letter,
  sentiment: BandSchema,
  negShare: BandSchema,
  intentDelta: BandSchema,
  redSegments: z.array(z.string()),
  goodSegments: z.array(z.string()),
  risingNegative: z.boolean(),
  replicas: count,
  openCompliance: z.boolean(),
});
export type VerdictInputs = z.infer<typeof VerdictInputsSchema>;

export const EvidencePackSchema = z.object({
  version: z.literal(1),
  hash: z.string(),
  scenario: z.object({
    question: z.string(),
    template: ReportTemplateEnum,
    subject: z.object({ name: z.string(), aliases: z.array(z.string()) }),
    competitors: z.array(z.string()),
    worldBrief: z.string(),
  }),
  groups: z.array(GroupSchema).min(1).max(4),
  series: z.record(z.string(), SeriesSchema),
  finals: z.partialRecord(Letter, ScalarBandsSchema),
  segmentFinals: z.partialRecord(Letter, z.record(z.string(), SegmentBandsSchema)),
  lifts: z.array(LiftSchema),
  segments: z.array(
    z.object({
      id: z.string(),
      name: z.string(),
      share: z.number(),
      isSkeptic: z.boolean(),
      description: z.string(),
    }),
  ),
  narratives: z.array(
    z.object({
      ref: z.string().regex(/^N\d+$/),
      letter: Letter,
      round: count,
      kind: NarrativeKindEnum,
      title: z.string(),
      summary: z.string(),
      stance: NarrativeStanceEnum,
      segmentsDriving: z.array(z.string()),
      momentum: NarrativeMomentumEnum,
      share: z.number(),
      postRefs: z.array(z.string()),
      risk: RiskAssessmentSchema.optional(),
    }),
  ),
  posts: z.array(PackPostSchema).max(120),
  cascades: z.array(
    z.object({ letter: Letter, rootRef: z.string(), size: count, depth: count, breadth: count }),
  ),
  panels: z.array(
    z.object({
      ref: z.string(),
      interviewId: z.uuid(),
      title: z.string(),
      n: count,
      questions: z.array(
        z.object({ id: z.string(), type: z.string(), text: z.string(), results: z.unknown() }),
      ),
      psm: z.unknown().optional(),
      gaborGranger: z.unknown().optional(),
      maxdiff: z.unknown().optional(),
    }),
  ),
  facts: z
    .array(z.object({ ref: z.string().regex(/^F\d+$/), statement: z.string(), quote: z.string() }))
    .max(15),
  cost: z.object({
    simulationUsd: z.number().min(0),
    perGroup: z.partialRecord(Letter, z.number().min(0)),
    llmCalls: count,
  }),
  verdictInputs: VerdictInputsSchema.nullable(),
  stats: z.object({
    posts: count,
    rounds: count,
    replicas: count,
    narratives: count,
    interviews: count,
    eligibleQuotes: count,
  }),
});
export type EvidencePack = z.infer<typeof EvidencePackSchema>;
