import { z } from "zod";

import {
  EventAuthorKindEnum,
  PlatformEnum,
  ReportTemplateEnum,
  WorldVarsSchema,
} from "@/lib/engine/schemas";
import { API_LIMITS } from "@/lib/config/limits";
import { LimitParam } from "@/lib/utils/pagination";

const SEED_MAX = 2 ** 31 - 8;
const MIN_ACTIVE_PER_ROUND = 5;
const MIN_COST_USD = 0.01;
const MIN_ESTIMATE_AGENTS = 20;
const DAY_MAX = 60;

/** Caps (rounds, round hours, replicas, active agents, events, cost) are 422 in the command (PD-6), so the shape stays loose here. */
export const ScheduleInput = z.discriminatedUnion("kind", [
  z.strictObject({
    kind: z.literal("preset"),
    preset: z.enum(["launch-week", "launch-week-extended", "uniform-12h"]),
    rounds: z.int().min(1).optional(),
  }),
  z.strictObject({ kind: z.literal("custom"), hours: z.array(z.int().min(1)).min(1) }),
]);

export const RunEventInput = z.strictObject({
  day: z.int().min(1).max(DAY_MAX),
  time: z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/),
  authorKind: EventAuthorKindEnum,
  authorAgentId: z.uuid().optional(),
  authorLabel: z.string().trim().max(60).optional(),
  platform: PlatformEnum,
  communitySlug: z.string().max(40).optional(),
  title: z.string().trim().min(1).max(80),
  content: z.string().min(1).max(800),
  aboutSubject: z.boolean().default(true),
  sentiment: z.number().min(-1).max(1).optional(),
  variables: WorldVarsSchema.default({}),
  reachBoost: z.number().min(1).max(3).default(1.5),
  targetSegments: z.array(z.string()).max(8).default([]),
});
export type RunEventInput = z.infer<typeof RunEventInput>;

const ConfigInput = z
  .strictObject({
    schedule: ScheduleInput.optional(),
    replicas: z.int().min(1).optional(),
    maxActivePerRound: z.int().min(MIN_ACTIVE_PER_ROUND).optional(),
    models: z
      .strictObject({ agent: z.string(), analyst: z.string(), writer: z.string() })
      .partial()
      .optional(),
    maxCostUsd: z.number().min(MIN_COST_USD).optional(),
    maxGroupCostUsd: z.number().positive().optional(),
    preset: z.enum(["quick", "standard", "thorough"]).optional(),
  })
  .default({});
export type RunConfigInput = z.infer<typeof ConfigInput>;

/** R15 body; R14 adds requestId. */
export const RunGroupDraft = z.strictObject({
  worldId: z.uuid(),
  variant: z.strictObject({
    label: z.string().trim().min(1).max(40),
    description: z.string().max(300).default(""),
    variables: WorldVarsSchema.default({}),
  }),
  config: ConfigInput,
  events: z.array(RunEventInput).optional(),
  baseSeed: z.int().min(0).max(SEED_MAX).optional(),
  autoReport: z.boolean().default(true),
  clonedFromId: z.uuid().optional(),
});
export type RunGroupDraft = z.infer<typeof RunGroupDraft>;
export const CreateRunGroupBody = RunGroupDraft.extend({ requestId: z.uuid().optional() });
export type CreateRunGroupBody = z.infer<typeof CreateRunGroupBody>;

/** R15 without a world (addendum G8): the wizard estimates before a world exists. */
export const SizeEstimateDraft = z.strictObject({
  agents: z.int().min(MIN_ESTIMATE_AGENTS),
  replicas: z.int().min(1).optional(),
  schedule: ScheduleInput.optional(),
  maxActivePerRound: z.int().min(MIN_ACTIVE_PER_ROUND).optional(),
  reportTemplate: ReportTemplateEnum.optional(),
});
export type SizeEstimateDraft = z.infer<typeof SizeEstimateDraft>;
export const EstimateBody = z.union([RunGroupDraft, SizeEstimateDraft]);
export type EstimateBody = z.infer<typeof EstimateBody>;

export const RunQuery = z.object({
  logsAfter: z.coerce.number().int().min(0).default(0),
  logLimit: z.coerce
    .number()
    .int()
    .min(1)
    .max(API_LIMITS.LOG_PAGE_MAX)
    .default(API_LIMITS.LOG_PAGE_DEFAULT),
});
export type RunQuery = z.infer<typeof RunQuery>;
export const RoundsQuery = z.object({
  from: z.coerce.number().int().min(0).optional(),
  to: z.coerce.number().int().min(0).optional(),
  segments: z.enum(["0", "1"]).default("1"),
});
export type RoundsQuery = z.infer<typeof RoundsQuery>;
export const PostsQuery = z.object({
  round: z.coerce.number().int().min(0).optional(),
  platform: PlatformEnum.optional(),
  segment: z.string().max(12).optional(),
  community: z.string().max(40).optional(),
  threadId: z.uuid().optional(),
  afterSeq: z.coerce.number().int().min(0).optional(),
  cursor: z.string().min(1).max(512).optional(),
  limit: LimitParam,
  order: z.enum(["desc", "asc"]).default("desc"),
});
export type PostsQuery = z.infer<typeof PostsQuery>;
export const AgentStatesQuery = z.object({
  round: z
    .union([z.literal("final"), z.string().regex(/^\d+$/).transform(Number)])
    .default("final"),
  cursor: z.string().min(1).max(512).optional(),
  limit: LimitParam,
});
export type AgentStatesQuery = z.infer<typeof AgentStatesQuery>;
