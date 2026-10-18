import { z } from "zod";

import { SlugSchema } from "./common";
import {
  ActorRoleEnum,
  ChartTypeEnum,
  EventAuthorKindEnum,
  PlatformEnum,
  ReportTemplateEnum,
  RunPresetEnum,
  ScenarioTemplateEnum,
  SchedulePresetEnum,
  SubjectKindEnum,
} from "./enums";
import { PanelQuestionSchema } from "./interview";
import { ScalarMetricKeyEnum } from "./metrics";
import { CommunitySchema, SegmentSchema } from "./population";
import { LibrarySegmentIdEnum } from "./scenario";

/** Shapes of the pure data in lib/templates (ENGINE.md sections 3.3-3.5, 6, 17.2, 18.8). */

/** Simulated time of day, "HH:MM" (ENGINE.md section 6.1). */
export const TimeOfDaySchema = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, "use HH:MM");

/** Who posts a template event: the subject brand, the neutral narrator, a competitor or an influencer-type actor. */
export const EVENT_AUTHOR_ROLES = ["brand", "narrator", "competitor", "influencer"] as const;
export const EventAuthorRoleEnum = z.enum(EVENT_AUTHOR_ROLES);
export type EventAuthorRole = z.infer<typeof EventAuthorRoleEnum>;

const WorldVarName = z.string().regex(/^[a-z][a-zA-Z0-9_]{0,31}$/);

/** A template's default event (FR-EVT-02); commands turn it into a `run_events` row per run group. */
export const DefaultRunEventSchema = z
  .object({
    day: z.int().min(1).max(30),
    time: TimeOfDaySchema,
    /** `run_events.author_kind`. */
    authorKind: EventAuthorKindEnum,
    /** The posting actor class used to pick the author agent. */
    authorRole: EventAuthorRoleEnum,
    /** The specific named actor that voices it when the world has one (media, governing body, athlete ...). */
    actorRole: ActorRoleEnum.optional(),
    /** `run_events.author_label` when no agent matches. */
    authorLabel: z.string().min(1).max(60),
    platform: PlatformEnum,
    communitySlug: SlugSchema.optional(),
    title: z.string().min(1).max(80),
    /** May contain `{{var}}` placeholders, rendered from the run's world variables at apply time. */
    content: z.string().min(1).max(800),
    /** Variant variables applied before the post (values come from the run group's variant). */
    setsVariables: z.array(WorldVarName).max(4).default([]),
    aboutSubject: z.boolean().default(true),
  })
  .refine((e) => e.platform !== "forum" || e.communitySlug !== undefined, {
    message: "forum events need a community",
    path: ["communitySlug"],
  });
export type DefaultRunEvent = z.infer<typeof DefaultRunEventSchema>;
export type DefaultRunEventInput = z.input<typeof DefaultRunEventSchema>;

/** Template communities carry no affinities: normalizePopulationSpec fills them per segment. */
export const TemplateCommunitySchema = CommunitySchema.extend({
  segmentAffinity: z.record(z.string(), z.number()).default({}),
});

export const ScenarioTemplateDefSchema = z.object({
  id: ScenarioTemplateEnum,
  label: z.string().min(1).max(40),
  questionShape: z.string().min(1).max(120),
  description: z.string().min(1).max(240),
  defaultReportTemplate: ReportTemplateEnum,
  primaryMetric: ScalarMetricKeyEnum,
  reportEmphasis: z.array(z.string().min(1).max(60)).min(1).max(4),
  defaultEvents: z.array(DefaultRunEventSchema).max(6),
  worldVariables: z.array(WorldVarName).max(4),
  defaultCommunities: z.array(TemplateCommunitySchema).min(3).max(6),
});
export type ScenarioTemplateDef = z.infer<typeof ScenarioTemplateDefSchema>;

export const ReportSectionDefSchema = z.object({
  id: SlugSchema,
  title: z.string().min(1).max(80),
  /** Rendered by code, not by a writer call (ENGINE.md section 17.2 "D"). */
  deterministic: z.boolean(),
  /** Written in summary-and-predictions after the other sections. */
  writtenLast: z.boolean().default(false),
  inputs: z.array(z.string().min(1).max(40)).max(8),
  defaultCharts: z.array(ChartTypeEnum).max(3),
});
export type ReportSectionDef = z.infer<typeof ReportSectionDefSchema>;

export const ReportTemplateDefSchema = z.object({
  id: ReportTemplateEnum,
  label: z.string().min(1).max(60),
  description: z.string().min(1).max(240),
  hasVerdict: z.boolean(),
  /** false = Later (calibration_review, API R22). */
  available: z.boolean(),
  sections: z.array(ReportSectionDefSchema).min(3).max(14),
});
export type ReportTemplateDef = z.infer<typeof ReportTemplateDefSchema>;

export const QuestionModuleSchema = z.object({
  id: SlugSchema,
  order: z.int().min(1).max(14),
  title: z.string().min(1).max(60),
  description: z.string().min(1).max(200),
  questions: z.array(PanelQuestionSchema).min(1).max(8),
});
export type QuestionModule = z.infer<typeof QuestionModuleSchema>;

/** A library segment is a complete population segment; `share` is its default share. */
export const LibrarySegmentSchema = SegmentSchema.extend({ id: LibrarySegmentIdEnum });
export type LibrarySegment = z.infer<typeof LibrarySegmentSchema>;

export const ActorOverlayEntrySchema = z.object({
  key: SlugSchema,
  name: z.string().min(2).max(60),
  role: ActorRoleEnum,
  description: z.string().max(200),
});
export type ActorOverlayEntry = z.infer<typeof ActorOverlayEntrySchema>;

export const SchedulePresetDefSchema = z.object({
  id: SchedulePresetEnum,
  label: z.string().min(1).max(40),
  hours: z.array(z.int().min(1).max(48)).min(1).max(30),
});
export type SchedulePresetDef = z.infer<typeof SchedulePresetDefSchema>;

export const RunPresetDefSchema = z.object({
  id: RunPresetEnum,
  label: z.string().min(1).max(40),
  size: z.int().min(20).max(300),
  replicas: z.int().min(1).max(7),
  schedule: z.object({
    kind: z.literal("preset"),
    preset: SchedulePresetEnum,
    rounds: z.int().min(1).max(30),
  }),
});
export type RunPresetDef = z.infer<typeof RunPresetDefSchema>;

const SegmentMixSchema = z
  .partialRecord(LibrarySegmentIdEnum, z.number().min(2).max(60))
  .refine(
    (mix) => Math.abs(Object.values(mix).reduce((s, v) => s + v, 0) - 100) <= 0.1,
    "mix must sum to 100",
  );

export const ExampleScenarioSchema = z.object({
  key: z.string().regex(/^ex\d-[a-z0-9-]+$/),
  title: z.string().min(1).max(80),
  question: z.string().min(20).max(300),
  template: ScenarioTemplateEnum,
  subject: z.object({
    name: z.string().min(1).max(80),
    kind: SubjectKindEnum,
    aliases: z.array(z.string().min(1).max(80)).max(6),
    isPublic: z.boolean(),
    company: z.string().min(1).max(80),
  }),
  competitors: z
    .array(z.object({ key: SlugSchema, description: z.string().min(1).max(80) }))
    .max(4),
  segmentMix: SegmentMixSchema,
  skeptic: z
    .object({ segmentId: LibrarySegmentIdEnum, baselineSentiment: z.number().min(-1).max(0) })
    .optional(),
  preset: RunPresetEnum,
  variants: z
    .array(
      z.object({
        label: z.string().min(1).max(40),
        variables: z.record(z.string(), z.union([z.string(), z.number()])),
      }),
    )
    .min(1)
    .max(4),
  events: z.array(DefaultRunEventSchema).min(1).max(8),
  reportTemplate: ReportTemplateEnum,
  seeds: z
    .array(z.object({ title: z.string().min(1).max(120), text: z.string().min(50).max(20_000) }))
    .min(1)
    .max(5),
  suggestedPanel: z.array(SlugSchema).min(1).max(14),
});
export type ExampleScenario = z.infer<typeof ExampleScenarioSchema>;
