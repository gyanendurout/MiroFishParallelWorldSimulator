import { pgEnum } from "drizzle-orm/pg-core";

import {
  ACTIVITY_TIERS,
  ACTOR_ROLES,
  ENTITY_TYPES,
  EVENT_AUTHOR_KINDS,
  FOLLOW_ORIGINS,
  INFLUENCE_TIERS,
  INTERVIEW_KINDS,
  INTERVIEW_STATUSES,
  JOB_LEVELS,
  JOB_REF_TYPES,
  LLM_CALL_STATUSES,
  LLM_PURPOSES,
  LLM_ROLES,
  NARRATIVE_KINDS,
  NARRATIVE_MOMENTA,
  NARRATIVE_STANCES,
  PARTIAL_REASONS,
  PLATFORMS,
  POST_KINDS,
  REACTION_KINDS,
  REPORT_STATUSES,
  REPORT_TEMPLATE_IDS,
  ROUND_STATUSES,
  RUN_STATUSES,
  SCENARIO_STATUSES,
  SCENARIO_TEMPLATE_IDS,
  SEED_KINDS,
  WORLD_SPEC_SOURCES,
  WORLD_STATUSES,
} from "@/lib/engine/schemas/enums";

/** Postgres enums built from the shared arrays (DATA_MODEL.md section 3). */
export const scenarioStatus = pgEnum("scenario_status", SCENARIO_STATUSES);
export const scenarioTemplate = pgEnum("scenario_template", SCENARIO_TEMPLATE_IDS);
export const seedKind = pgEnum("seed_kind", SEED_KINDS);
export const entityType = pgEnum("entity_type", ENTITY_TYPES);
export const worldStatus = pgEnum("world_status", WORLD_STATUSES);
export const worldSpecSource = pgEnum("world_spec_source", WORLD_SPEC_SOURCES);
export const actorRole = pgEnum("actor_role", ACTOR_ROLES);
export const activityTier = pgEnum("activity_tier", ACTIVITY_TIERS);
export const influenceTier = pgEnum("influence_tier", INFLUENCE_TIERS);
export const platform = pgEnum("platform", PLATFORMS);
export const runStatus = pgEnum("run_status", RUN_STATUSES);
export const partialReason = pgEnum("partial_reason", PARTIAL_REASONS);
export const roundStatus = pgEnum("round_status", ROUND_STATUSES);
export const eventAuthorKind = pgEnum("event_author_kind", EVENT_AUTHOR_KINDS);
export const postKind = pgEnum("post_kind", POST_KINDS);
export const reactionKind = pgEnum("reaction_kind", REACTION_KINDS);
export const followOrigin = pgEnum("follow_origin", FOLLOW_ORIGINS);
export const narrativeKind = pgEnum("narrative_kind", NARRATIVE_KINDS);
export const narrativeStance = pgEnum("narrative_stance", NARRATIVE_STANCES);
export const narrativeMomentum = pgEnum("narrative_momentum", NARRATIVE_MOMENTA);
export const reportTemplate = pgEnum("report_template", REPORT_TEMPLATE_IDS);
export const reportStatus = pgEnum("report_status", REPORT_STATUSES);
export const interviewKind = pgEnum("interview_kind", INTERVIEW_KINDS);
export const interviewStatus = pgEnum("interview_status", INTERVIEW_STATUSES);
export const llmRole = pgEnum("llm_role", LLM_ROLES);
export const llmPurpose = pgEnum("llm_purpose", LLM_PURPOSES);
export const llmCallStatus = pgEnum("llm_call_status", LLM_CALL_STATUSES);
export const jobLevel = pgEnum("job_level", JOB_LEVELS);
export const jobRefType = pgEnum("job_ref_type", JOB_REF_TYPES);
