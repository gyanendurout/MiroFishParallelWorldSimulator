import { z } from "zod";

/**
 * One list per enum (DATA_MODEL.md section 3). lib/db/schema/enums.ts builds the Postgres enums from
 * these arrays, so the database, the API and the engine share a single source. Values are only ever
 * appended (a new migration), never renamed or removed. Template and preset lists end in `_IDS`:
 * `@/lib/templates` exports their definitions as SCENARIO_TEMPLATES, REPORT_TEMPLATES, RUN_PRESETS.
 */
export const SCENARIO_STATUSES = ["draft", "ingesting", "ready", "failed"] as const;
export const SCENARIO_TEMPLATE_IDS = [
  "launch_pricing",
  "message_test",
  "pr_crisis",
  "competitor_move",
  "policy_change",
  "sponsorship",
  "custom",
] as const;
export const SEED_KINDS = ["file", "url", "text"] as const;
export const ENTITY_TYPES = [
  "person",
  "organization",
  "brand",
  "product",
  "community",
  "place",
  "event",
  "concept",
  "metric",
  "policy",
] as const;
export const WORLD_STATUSES = ["queued", "building", "ready", "failed"] as const;
export const WORLD_SPEC_SOURCES = ["generated", "library", "user", "edited", "example"] as const;
export const ACTOR_ROLES = [
  "brand",
  "competitor",
  "media",
  "reviewer",
  "retailer",
  "customer_service",
  "governing_body",
  "forum_regular",
  "athlete",
] as const;
export const ACTIVITY_TIERS = ["lurker", "occasional", "regular", "heavy"] as const;
export const INFLUENCE_TIERS = ["nano", "micro", "macro"] as const;
export const PLATFORMS = ["feed", "forum"] as const;
export const RUN_STATUSES = [
  "queued",
  "running",
  "completed",
  "completed_partial",
  "failed",
  "cancelled",
] as const;
export const PARTIAL_REASONS = [
  "cost_cap",
  "group_cost_cap",
  "step_budget",
  "replicas_incomplete",
] as const;
export const ROUND_STATUSES = ["pending", "running", "settled"] as const;
export const EVENT_AUTHOR_KINDS = [
  "narrator",
  "brand",
  "competitor",
  "media",
  "named_actor",
] as const;
export const POST_KINDS = ["seed", "event", "post", "reply", "repost", "quote"] as const;
export const REACTION_KINDS = ["like"] as const;
export const FOLLOW_ORIGINS = ["initial", "simulated"] as const;
export const NARRATIVE_KINDS = ["narrative", "risk"] as const;
export const NARRATIVE_STANCES = ["positive", "negative", "mixed", "neutral"] as const;
export const NARRATIVE_MOMENTA = ["rising", "steady", "fading"] as const;
export const REPORT_TEMPLATE_IDS = [
  "launch_pricing_memo",
  "price_sensitivity",
  "concept_claims",
  "market_pulse",
  "calibration_review",
] as const;
export const REPORT_STATUSES = ["queued", "generating", "ready", "partial", "failed"] as const;
export const INTERVIEW_KINDS = ["chat", "panel"] as const;
export const INTERVIEW_STATUSES = ["active", "queued", "running", "completed", "failed"] as const;
export const LLM_ROLES = ["agent", "analyst", "writer"] as const;
export const LLM_PURPOSES = [
  "kg_extract",
  "kg_merge",
  "population_spec",
  "persona_batch",
  "seed_posts",
  "agent_turn",
  "memory_summary",
  "narratives",
  "report_section",
  "report_summary",
  "interview_chat",
  "panel_answer",
  "panel_map",
] as const;
export const LLM_CALL_STATUSES = ["ok", "repaired", "fallback", "failed"] as const;
export const JOB_LEVELS = ["debug", "info", "warn", "error"] as const;
export const JOB_REF_TYPES = [
  "scenario",
  "world",
  "run_group",
  "run",
  "report",
  "interview",
] as const;

/** Enumerations stored inside JSONB only (validated by Zod, not Postgres enums). */
export const VERDICTS = ["go", "conditional_go", "limited_release", "no_go"] as const;
export const EVIDENCE_GRADES = ["E1", "E2", "E3", "E4", "E5"] as const;
export const CHART_TYPES = [
  "trajectory",
  "distribution",
  "share_of_voice",
  "segment_bars",
  "lift",
  "psm",
  "demand",
] as const;
export const PANEL_QUESTION_TYPES = [
  "scale",
  "yesno",
  "choice",
  "open",
  "price_psm",
  "price_gg",
] as const;
export const RUN_PRESET_IDS = ["quick", "standard", "thorough"] as const;
export const SCHEDULE_PRESETS = ["launch-week", "launch-week-extended", "uniform-12h"] as const;
export const INCOME_BANDS = ["low", "lower_middle", "middle", "upper_middle", "high"] as const;
export const EXPERIENCE_LEVELS = ["newcomer", "intermediate", "experienced", "expert"] as const;
export const SUBJECT_KINDS = [
  "product",
  "brand",
  "service",
  "policy",
  "event",
  "message",
  "person",
  "other",
] as const;
export const VARIANT_LETTERS = ["A", "B", "C", "D"] as const;

export const ScenarioStatusEnum = z.enum(SCENARIO_STATUSES);
export const ScenarioTemplateEnum = z.enum(SCENARIO_TEMPLATE_IDS);
export const SeedKindEnum = z.enum(SEED_KINDS);
export const EntityTypeEnum = z.enum(ENTITY_TYPES);
export const WorldStatusEnum = z.enum(WORLD_STATUSES);
export const WorldSpecSourceEnum = z.enum(WORLD_SPEC_SOURCES);
export const ActorRoleEnum = z.enum(ACTOR_ROLES);
export const ActivityTierEnum = z.enum(ACTIVITY_TIERS);
export const InfluenceTierEnum = z.enum(INFLUENCE_TIERS);
export const PlatformEnum = z.enum(PLATFORMS);
export const RunStatusEnum = z.enum(RUN_STATUSES);
export const PartialReasonEnum = z.enum(PARTIAL_REASONS);
export const RoundStatusEnum = z.enum(ROUND_STATUSES);
export const EventAuthorKindEnum = z.enum(EVENT_AUTHOR_KINDS);
export const PostKindEnum = z.enum(POST_KINDS);
export const NarrativeKindEnum = z.enum(NARRATIVE_KINDS);
export const NarrativeStanceEnum = z.enum(NARRATIVE_STANCES);
export const NarrativeMomentumEnum = z.enum(NARRATIVE_MOMENTA);
export const ReportTemplateEnum = z.enum(REPORT_TEMPLATE_IDS);
export const ReportStatusEnum = z.enum(REPORT_STATUSES);
export const InterviewKindEnum = z.enum(INTERVIEW_KINDS);
export const InterviewStatusEnum = z.enum(INTERVIEW_STATUSES);
export const LlmRoleEnum = z.enum(LLM_ROLES);
export const LlmPurposeEnum = z.enum(LLM_PURPOSES);
export const LlmCallStatusEnum = z.enum(LLM_CALL_STATUSES);
export const JobLevelEnum = z.enum(JOB_LEVELS);
export const JobRefTypeEnum = z.enum(JOB_REF_TYPES);
export const VerdictValueEnum = z.enum(VERDICTS);
export const EvidenceGradeEnum = z.enum(EVIDENCE_GRADES);
export const ChartTypeEnum = z.enum(CHART_TYPES);
export const PanelQuestionTypeEnum = z.enum(PANEL_QUESTION_TYPES);
export const RunPresetEnum = z.enum(RUN_PRESET_IDS);
export const SchedulePresetEnum = z.enum(SCHEDULE_PRESETS);
export const IncomeBandEnum = z.enum(INCOME_BANDS);
export const ExperienceLevelEnum = z.enum(EXPERIENCE_LEVELS);
export const SubjectKindEnum = z.enum(SUBJECT_KINDS);
export const VariantLetterEnum = z.enum(VARIANT_LETTERS);

export type ScenarioStatus = z.infer<typeof ScenarioStatusEnum>;
export type ScenarioTemplate = z.infer<typeof ScenarioTemplateEnum>;
export type SeedKind = z.infer<typeof SeedKindEnum>;
export type EntityType = z.infer<typeof EntityTypeEnum>;
export type WorldStatus = z.infer<typeof WorldStatusEnum>;
export type WorldSpecSource = z.infer<typeof WorldSpecSourceEnum>;
export type ActorRole = z.infer<typeof ActorRoleEnum>;
export type ActivityTier = z.infer<typeof ActivityTierEnum>;
export type InfluenceTier = z.infer<typeof InfluenceTierEnum>;
export type Platform = z.infer<typeof PlatformEnum>;
export type RunStatus = z.infer<typeof RunStatusEnum>;
export type PartialReason = z.infer<typeof PartialReasonEnum>;
export type RoundStatus = z.infer<typeof RoundStatusEnum>;
export type EventAuthorKind = z.infer<typeof EventAuthorKindEnum>;
export type PostKind = z.infer<typeof PostKindEnum>;
export type NarrativeKind = z.infer<typeof NarrativeKindEnum>;
export type NarrativeStance = z.infer<typeof NarrativeStanceEnum>;
export type NarrativeMomentum = z.infer<typeof NarrativeMomentumEnum>;
export type ReportTemplate = z.infer<typeof ReportTemplateEnum>;
export type ReportStatus = z.infer<typeof ReportStatusEnum>;
export type InterviewKind = z.infer<typeof InterviewKindEnum>;
export type InterviewStatus = z.infer<typeof InterviewStatusEnum>;
export type LlmRole = z.infer<typeof LlmRoleEnum>;
export type LlmPurpose = z.infer<typeof LlmPurposeEnum>;
export type LlmCallStatus = z.infer<typeof LlmCallStatusEnum>;
export type JobLevel = z.infer<typeof JobLevelEnum>;
export type JobRefType = z.infer<typeof JobRefTypeEnum>;
export type VerdictValue = z.infer<typeof VerdictValueEnum>;
export type EvidenceGrade = z.infer<typeof EvidenceGradeEnum>;
export type ChartType = z.infer<typeof ChartTypeEnum>;
export type PanelQuestionType = z.infer<typeof PanelQuestionTypeEnum>;
export type RunPreset = z.infer<typeof RunPresetEnum>;
export type SchedulePreset = z.infer<typeof SchedulePresetEnum>;
export type IncomeBand = z.infer<typeof IncomeBandEnum>;
export type ExperienceLevel = z.infer<typeof ExperienceLevelEnum>;
export type SubjectKind = z.infer<typeof SubjectKindEnum>;
export type VariantLetter = z.infer<typeof VariantLetterEnum>;
