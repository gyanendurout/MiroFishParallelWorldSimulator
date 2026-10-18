CREATE TYPE "public"."activity_tier" AS ENUM('lurker', 'occasional', 'regular', 'heavy');--> statement-breakpoint
CREATE TYPE "public"."actor_role" AS ENUM('brand', 'competitor', 'media', 'reviewer', 'retailer', 'customer_service', 'governing_body', 'forum_regular', 'athlete');--> statement-breakpoint
CREATE TYPE "public"."entity_type" AS ENUM('person', 'organization', 'brand', 'product', 'community', 'place', 'event', 'concept', 'metric', 'policy');--> statement-breakpoint
CREATE TYPE "public"."event_author_kind" AS ENUM('narrator', 'brand', 'competitor', 'media', 'named_actor');--> statement-breakpoint
CREATE TYPE "public"."follow_origin" AS ENUM('initial', 'simulated');--> statement-breakpoint
CREATE TYPE "public"."influence_tier" AS ENUM('nano', 'micro', 'macro');--> statement-breakpoint
CREATE TYPE "public"."interview_kind" AS ENUM('chat', 'panel');--> statement-breakpoint
CREATE TYPE "public"."interview_status" AS ENUM('active', 'queued', 'running', 'completed', 'failed');--> statement-breakpoint
CREATE TYPE "public"."job_level" AS ENUM('debug', 'info', 'warn', 'error');--> statement-breakpoint
CREATE TYPE "public"."job_ref_type" AS ENUM('scenario', 'world', 'run_group', 'run', 'report', 'interview');--> statement-breakpoint
CREATE TYPE "public"."llm_call_status" AS ENUM('ok', 'repaired', 'fallback', 'failed');--> statement-breakpoint
CREATE TYPE "public"."llm_purpose" AS ENUM('kg_extract', 'kg_merge', 'population_spec', 'persona_batch', 'seed_posts', 'agent_turn', 'memory_summary', 'narratives', 'report_section', 'report_summary', 'interview_chat', 'panel_answer', 'panel_map');--> statement-breakpoint
CREATE TYPE "public"."llm_role" AS ENUM('agent', 'analyst', 'writer');--> statement-breakpoint
CREATE TYPE "public"."narrative_kind" AS ENUM('narrative', 'risk');--> statement-breakpoint
CREATE TYPE "public"."narrative_momentum" AS ENUM('rising', 'steady', 'fading');--> statement-breakpoint
CREATE TYPE "public"."narrative_stance" AS ENUM('positive', 'negative', 'mixed', 'neutral');--> statement-breakpoint
CREATE TYPE "public"."partial_reason" AS ENUM('cost_cap', 'group_cost_cap', 'step_budget', 'replicas_incomplete');--> statement-breakpoint
CREATE TYPE "public"."platform" AS ENUM('feed', 'forum');--> statement-breakpoint
CREATE TYPE "public"."post_kind" AS ENUM('seed', 'event', 'post', 'reply', 'repost', 'quote');--> statement-breakpoint
CREATE TYPE "public"."reaction_kind" AS ENUM('like');--> statement-breakpoint
CREATE TYPE "public"."report_status" AS ENUM('queued', 'generating', 'ready', 'partial', 'failed');--> statement-breakpoint
CREATE TYPE "public"."report_template" AS ENUM('launch_pricing_memo', 'price_sensitivity', 'concept_claims', 'market_pulse', 'calibration_review');--> statement-breakpoint
CREATE TYPE "public"."round_status" AS ENUM('pending', 'running', 'settled');--> statement-breakpoint
CREATE TYPE "public"."run_status" AS ENUM('queued', 'running', 'completed', 'completed_partial', 'failed', 'cancelled');--> statement-breakpoint
CREATE TYPE "public"."scenario_status" AS ENUM('draft', 'ingesting', 'ready', 'failed');--> statement-breakpoint
CREATE TYPE "public"."scenario_template" AS ENUM('launch_pricing', 'message_test', 'pr_crisis', 'competitor_move', 'policy_change', 'sponsorship', 'custom');--> statement-breakpoint
CREATE TYPE "public"."seed_kind" AS ENUM('file', 'url', 'text');--> statement-breakpoint
CREATE TYPE "public"."world_spec_source" AS ENUM('generated', 'library', 'user', 'edited', 'example');--> statement-breakpoint
CREATE TYPE "public"."world_status" AS ENUM('queued', 'building', 'ready', 'failed');--> statement-breakpoint
CREATE TABLE "agent_follows" (
	"id" uuid PRIMARY KEY NOT NULL,
	"world_id" uuid NOT NULL,
	"run_id" uuid,
	"follower_id" uuid NOT NULL,
	"followee_id" uuid NOT NULL,
	"origin" "follow_origin" NOT NULL,
	"round" smallint DEFAULT 0 NOT NULL,
	"created_at" timestamp (3) with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "follows_uq" UNIQUE NULLS NOT DISTINCT("run_id","follower_id","followee_id"),
	CONSTRAINT "follows_no_self" CHECK ("agent_follows"."follower_id" <> "agent_follows"."followee_id"),
	CONSTRAINT "follows_origin_matches_run" CHECK (("agent_follows"."origin" = 'initial') = ("agent_follows"."run_id" is null))
);
--> statement-breakpoint
ALTER TABLE "agent_follows" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "agents" (
	"id" uuid PRIMARY KEY NOT NULL,
	"world_id" uuid NOT NULL,
	"index" integer NOT NULL,
	"segment_id" text,
	"actor_role" "actor_role",
	"name" text NOT NULL,
	"handle" text NOT NULL,
	"activity_tier" "activity_tier" NOT NULL,
	"influence_tier" "influence_tier" NOT NULL,
	"attributes" jsonb NOT NULL,
	"persona" jsonb NOT NULL,
	"baseline" jsonb NOT NULL,
	"system_prompt" text NOT NULL,
	"system_prompt_hash" text NOT NULL,
	"prompt_tokens" integer NOT NULL,
	"seed" integer NOT NULL,
	"model" text NOT NULL,
	"prompt_version" text NOT NULL,
	"created_at" timestamp (3) with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "agents_world_index_uq" UNIQUE("world_id","index"),
	CONSTRAINT "agents_world_handle_uq" UNIQUE("world_id","handle")
);
--> statement-breakpoint
ALTER TABLE "agents" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "communities" (
	"id" uuid PRIMARY KEY NOT NULL,
	"world_id" uuid NOT NULL,
	"slug" text NOT NULL,
	"name" text NOT NULL,
	"description" text NOT NULL,
	"topic_tags" text[] DEFAULT '{}'::text[] NOT NULL,
	"segment_affinity" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"member_count" integer DEFAULT 0 NOT NULL,
	"created_at" timestamp (3) with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "communities_world_slug_uq" UNIQUE("world_id","slug")
);
--> statement-breakpoint
ALTER TABLE "communities" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "interviews" (
	"id" uuid PRIMARY KEY NOT NULL,
	"scenario_id" uuid NOT NULL,
	"run_group_id" uuid NOT NULL,
	"run_id" uuid NOT NULL,
	"kind" "interview_kind" NOT NULL,
	"status" "interview_status" NOT NULL,
	"agent_id" uuid,
	"title" text NOT NULL,
	"panel" jsonb,
	"agent_ids" uuid[] DEFAULT '{}'::uuid[] NOT NULL,
	"transcript" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"answers" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"results" jsonb,
	"progress" jsonb,
	"model_ids" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"prompt_version" text NOT NULL,
	"seed" integer NOT NULL,
	"cost_usd" numeric(12, 6) DEFAULT 0 NOT NULL,
	"error" jsonb,
	"request_id" uuid,
	"created_at" timestamp (3) with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp (3) with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "interviews_cost_ck" CHECK ("interviews"."cost_usd" >= 0 and "interviews"."cost_usd" <> 'NaN'::numeric)
);
--> statement-breakpoint
ALTER TABLE "interviews" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "entities" (
	"id" uuid PRIMARY KEY NOT NULL,
	"scenario_id" uuid NOT NULL,
	"name" text NOT NULL,
	"normalized_name" text NOT NULL,
	"type" "entity_type" NOT NULL,
	"aliases" text[] DEFAULT '{}'::text[] NOT NULL,
	"description" text DEFAULT '' NOT NULL,
	"mentions" integer DEFAULT 1 NOT NULL,
	"salience" double precision NOT NULL,
	"source_refs" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"model" text NOT NULL,
	"prompt_version" text NOT NULL,
	"created_at" timestamp (3) with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "entities_scenario_type_name_uq" UNIQUE("scenario_id","type","normalized_name")
);
--> statement-breakpoint
ALTER TABLE "entities" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "facts" (
	"id" uuid PRIMARY KEY NOT NULL,
	"scenario_id" uuid NOT NULL,
	"statement" text NOT NULL,
	"entity_ids" uuid[] DEFAULT '{}'::uuid[] NOT NULL,
	"seed_document_id" uuid,
	"chunk_index" integer NOT NULL,
	"quote" text NOT NULL,
	"confidence" double precision NOT NULL,
	"salience" double precision NOT NULL,
	"created_at" timestamp (3) with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "facts" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "relations" (
	"id" uuid PRIMARY KEY NOT NULL,
	"scenario_id" uuid NOT NULL,
	"source_entity_id" uuid NOT NULL,
	"target_entity_id" uuid NOT NULL,
	"type" text NOT NULL,
	"description" text DEFAULT '' NOT NULL,
	"weight" double precision DEFAULT 1 NOT NULL,
	"source_refs" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"created_at" timestamp (3) with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "relations_uq" UNIQUE("scenario_id","source_entity_id","target_entity_id","type"),
	CONSTRAINT "relations_no_self_loop" CHECK ("relations"."source_entity_id" <> "relations"."target_entity_id")
);
--> statement-breakpoint
ALTER TABLE "relations" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "exposures" (
	"run_id" uuid NOT NULL,
	"round" smallint NOT NULL,
	"agent_id" uuid NOT NULL,
	"post_ids" uuid[] DEFAULT '{}'::uuid[] NOT NULL,
	"thread_ids" uuid[] DEFAULT '{}'::uuid[] NOT NULL,
	"seen_reply_ids" uuid[] DEFAULT '{}'::uuid[] NOT NULL,
	"subject_exposed" boolean NOT NULL,
	"subject_item_count" smallint DEFAULT 0 NOT NULL,
	"new_item_count" smallint DEFAULT 0 NOT NULL,
	"created_at" timestamp (3) with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "exposures_pk" PRIMARY KEY("run_id","round","agent_id")
);
--> statement-breakpoint
ALTER TABLE "exposures" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "posts" (
	"id" uuid PRIMARY KEY NOT NULL,
	"world_id" uuid NOT NULL,
	"run_id" uuid,
	"round" smallint NOT NULL,
	"seq" integer NOT NULL,
	"sim_minute" integer NOT NULL,
	"platform" "platform" NOT NULL,
	"kind" "post_kind" NOT NULL,
	"community_slug" text,
	"author_agent_id" uuid,
	"author_label" text,
	"author_segment_id" text,
	"run_event_id" uuid,
	"parent_post_id" uuid,
	"root_post_id" uuid,
	"quoted_post_id" uuid,
	"origin_post_id" uuid,
	"title" text,
	"content" text NOT NULL,
	"sentiment" double precision NOT NULL,
	"topics" text[] DEFAULT '{}'::text[] NOT NULL,
	"mentions_subject" boolean NOT NULL,
	"brand_mentions" text[] DEFAULT '{}'::text[] NOT NULL,
	"author_intent" double precision,
	"like_count" integer DEFAULT 0 NOT NULL,
	"base_like_count" smallint DEFAULT 0 NOT NULL,
	"reply_count" integer DEFAULT 0 NOT NULL,
	"repost_count" integer DEFAULT 0 NOT NULL,
	"quote_count" integer DEFAULT 0 NOT NULL,
	"exposure_count" integer DEFAULT 0 NOT NULL,
	"engagement" double precision DEFAULT 0 NOT NULL,
	"hot_score" double precision,
	"created_at" timestamp (3) with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "posts_seq_uq" UNIQUE NULLS NOT DISTINCT("world_id","run_id","seq"),
	CONSTRAINT "posts_title_ck" CHECK ("posts"."title" is null or ("posts"."platform" = 'forum' and "posts"."parent_post_id" is null and char_length("posts"."title") <= 120)),
	CONSTRAINT "posts_origin_ck" CHECK ("posts"."origin_post_id" is null or ("posts"."run_id" is not null and "posts"."kind" = 'seed'))
);
--> statement-breakpoint
ALTER TABLE "posts" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "reactions" (
	"id" uuid PRIMARY KEY NOT NULL,
	"run_id" uuid NOT NULL,
	"round" smallint NOT NULL,
	"post_id" uuid NOT NULL,
	"agent_id" uuid NOT NULL,
	"kind" "reaction_kind" DEFAULT 'like' NOT NULL,
	"created_at" timestamp (3) with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "reactions_uq" UNIQUE("run_id","post_id","agent_id","kind")
);
--> statement-breakpoint
ALTER TABLE "reactions" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "reports" (
	"id" uuid PRIMARY KEY NOT NULL,
	"scenario_id" uuid NOT NULL,
	"run_group_id" uuid NOT NULL,
	"compare_run_group_ids" uuid[] DEFAULT '{}'::uuid[] NOT NULL,
	"template" "report_template" NOT NULL,
	"status" "report_status" DEFAULT 'queued' NOT NULL,
	"title" text NOT NULL,
	"sections" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"predictions" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"verdict" jsonb,
	"bottom_line" jsonb,
	"evidence_pack" jsonb,
	"evidence_hash" text,
	"audit" jsonb,
	"markdown" text,
	"progress" jsonb,
	"is_mock" boolean NOT NULL,
	"human_evidence_attached" boolean DEFAULT false NOT NULL,
	"model_ids" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"prompt_version" text NOT NULL,
	"seed" integer NOT NULL,
	"cost_usd" numeric(12, 6) DEFAULT 0 NOT NULL,
	"error" jsonb,
	"request_id" uuid,
	"started_at" timestamp (3) with time zone,
	"completed_at" timestamp (3) with time zone,
	"created_at" timestamp (3) with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp (3) with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "reports_cost_ck" CHECK ("reports"."cost_usd" >= 0 and "reports"."cost_usd" <> 'NaN'::numeric)
);
--> statement-breakpoint
ALTER TABLE "reports" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "agent_states" (
	"run_id" uuid NOT NULL,
	"agent_id" uuid NOT NULL,
	"round" smallint NOT NULL,
	"awareness" double precision NOT NULL,
	"sentiment" double precision NOT NULL,
	"intent" double precision NOT NULL,
	"confidence" double precision NOT NULL,
	"stance_text" text NOT NULL,
	"aware" boolean NOT NULL,
	"evidence" smallint,
	"llm_awareness" double precision,
	"llm_sentiment" double precision,
	"llm_intent" double precision,
	"fj_sentiment" double precision,
	"fj_intent" double precision,
	"shadow_awareness" double precision NOT NULL,
	"shadow_sentiment" double precision NOT NULL,
	"shadow_intent" double precision NOT NULL,
	"active" boolean DEFAULT false NOT NULL,
	"exposed" boolean DEFAULT false NOT NULL,
	"last_active_round" smallint,
	"active_turns" smallint DEFAULT 0 NOT NULL,
	"turn_status" "llm_call_status",
	"inner_thought" text,
	"memory_note" text,
	"memory_summary" text,
	"created_at" timestamp (3) with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "agent_states_pk" PRIMARY KEY("run_id","agent_id","round")
);
--> statement-breakpoint
ALTER TABLE "agent_states" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "narratives" (
	"id" uuid PRIMARY KEY NOT NULL,
	"run_id" uuid NOT NULL,
	"round" smallint NOT NULL,
	"kind" "narrative_kind" NOT NULL,
	"ordinal" smallint NOT NULL,
	"title" text NOT NULL,
	"summary" text NOT NULL,
	"stance" "narrative_stance" NOT NULL,
	"segments_driving" text[] DEFAULT '{}'::text[] NOT NULL,
	"representative_post_ids" uuid[] DEFAULT '{}'::uuid[] NOT NULL,
	"momentum" "narrative_momentum" NOT NULL,
	"share_of_posts" double precision NOT NULL,
	"risk" jsonb,
	"model" text NOT NULL,
	"prompt_version" text NOT NULL,
	"seed" integer NOT NULL,
	"created_at" timestamp (3) with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "narratives_uq" UNIQUE("run_id","round","kind","ordinal")
);
--> statement-breakpoint
ALTER TABLE "narratives" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "run_events" (
	"id" uuid PRIMARY KEY NOT NULL,
	"run_group_id" uuid NOT NULL,
	"ordinal" smallint NOT NULL,
	"sim_minute" integer NOT NULL,
	"round" smallint NOT NULL,
	"author_kind" "event_author_kind" NOT NULL,
	"author_agent_id" uuid,
	"author_label" text NOT NULL,
	"platform" "platform" NOT NULL,
	"community_slug" text,
	"title" text NOT NULL,
	"content" text NOT NULL,
	"about_subject" boolean DEFAULT true NOT NULL,
	"sentiment" double precision NOT NULL,
	"variables" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"reach_boost" double precision DEFAULT 1.5 NOT NULL,
	"target_segments" text[] DEFAULT '{}'::text[] NOT NULL,
	"created_at" timestamp (3) with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "run_events_uq" UNIQUE("run_group_id","ordinal")
);
--> statement-breakpoint
ALTER TABLE "run_events" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "run_groups" (
	"id" uuid PRIMARY KEY NOT NULL,
	"scenario_id" uuid NOT NULL,
	"world_id" uuid NOT NULL,
	"label" text NOT NULL,
	"variant" jsonb NOT NULL,
	"config" jsonb NOT NULL,
	"base_seed" integer NOT NULL,
	"replicas" smallint NOT NULL,
	"status" "run_status" DEFAULT 'queued' NOT NULL,
	"partial_reason" "partial_reason",
	"auto_report" boolean DEFAULT true NOT NULL,
	"aggregate" jsonb,
	"estimate" jsonb NOT NULL,
	"cost_usd" numeric(12, 6) DEFAULT 0 NOT NULL,
	"cloned_from_id" uuid,
	"error" jsonb,
	"request_id" uuid,
	"started_at" timestamp (3) with time zone,
	"completed_at" timestamp (3) with time zone,
	"created_at" timestamp (3) with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp (3) with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "run_groups_cost_ck" CHECK ("run_groups"."cost_usd" >= 0 and "run_groups"."cost_usd" <> 'NaN'::numeric)
);
--> statement-breakpoint
ALTER TABLE "run_groups" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "run_rounds" (
	"run_id" uuid NOT NULL,
	"round" smallint NOT NULL,
	"sim_start_minute" integer NOT NULL,
	"hours" double precision NOT NULL,
	"status" "round_status" DEFAULT 'pending' NOT NULL,
	"active_count" smallint DEFAULT 0 NOT NULL,
	"planned_batches" smallint DEFAULT 0 NOT NULL,
	"completed_batches" smallint DEFAULT 0 NOT NULL,
	"llm_calls" integer DEFAULT 0 NOT NULL,
	"cost_usd" numeric(12, 6) DEFAULT 0 NOT NULL,
	"metrics" jsonb,
	"started_at" timestamp (3) with time zone,
	"settled_at" timestamp (3) with time zone,
	"created_at" timestamp (3) with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "run_rounds_pk" PRIMARY KEY("run_id","round"),
	CONSTRAINT "run_rounds_cost_ck" CHECK ("run_rounds"."cost_usd" >= 0 and "run_rounds"."cost_usd" <> 'NaN'::numeric)
);
--> statement-breakpoint
ALTER TABLE "run_rounds" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "runs" (
	"id" uuid PRIMARY KEY NOT NULL,
	"run_group_id" uuid NOT NULL,
	"world_id" uuid NOT NULL,
	"scenario_id" uuid NOT NULL,
	"replica_index" smallint NOT NULL,
	"seed" integer NOT NULL,
	"status" "run_status" DEFAULT 'queued' NOT NULL,
	"partial_reason" "partial_reason",
	"config" jsonb NOT NULL,
	"world_vars" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"current_round" smallint DEFAULT 0 NOT NULL,
	"total_rounds" smallint NOT NULL,
	"cancel_requested" boolean DEFAULT false NOT NULL,
	"dispatched_at" timestamp (3) with time zone,
	"dispatch_count" smallint DEFAULT 0 NOT NULL,
	"progress" jsonb NOT NULL,
	"cost_usd" numeric(12, 6) DEFAULT 0 NOT NULL,
	"llm_call_count" integer DEFAULT 0 NOT NULL,
	"digest" text,
	"error" jsonb,
	"started_at" timestamp (3) with time zone,
	"completed_at" timestamp (3) with time zone,
	"created_at" timestamp (3) with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp (3) with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "runs_group_replica_uq" UNIQUE("run_group_id","replica_index"),
	CONSTRAINT "runs_cost_ck" CHECK ("runs"."cost_usd" >= 0 and "runs"."cost_usd" <> 'NaN'::numeric)
);
--> statement-breakpoint
ALTER TABLE "runs" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "scenarios" (
	"id" uuid PRIMARY KEY NOT NULL,
	"title" text NOT NULL,
	"question" text NOT NULL,
	"description" text,
	"template" "scenario_template" NOT NULL,
	"status" "scenario_status" DEFAULT 'draft' NOT NULL,
	"subject_hint" text,
	"seed" integer NOT NULL,
	"settings" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"knowledge_stale" boolean DEFAULT false NOT NULL,
	"knowledge_stats" jsonb,
	"progress" jsonb,
	"example_key" text,
	"error" jsonb,
	"request_id" uuid,
	"created_at" timestamp (3) with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp (3) with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "scenarios" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "seed_documents" (
	"id" uuid PRIMARY KEY NOT NULL,
	"scenario_id" uuid NOT NULL,
	"kind" "seed_kind" NOT NULL,
	"title" text NOT NULL,
	"filename" text,
	"mime_type" text,
	"source_url" text,
	"final_url" text,
	"fetched_at" timestamp (3) with time zone,
	"byte_size" integer,
	"char_count" integer NOT NULL,
	"word_count" integer NOT NULL,
	"token_estimate" integer NOT NULL,
	"content_text" text NOT NULL,
	"content_hash" text NOT NULL,
	"parse_warnings" text[] DEFAULT '{}'::text[] NOT NULL,
	"extracted_at" timestamp (3) with time zone,
	"created_at" timestamp (3) with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "seeds_scenario_hash_uq" UNIQUE("scenario_id","content_hash")
);
--> statement-breakpoint
ALTER TABLE "seed_documents" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "job_events" (
	"seq" bigint PRIMARY KEY GENERATED ALWAYS AS IDENTITY (sequence name "job_events_seq_seq" INCREMENT BY 1 MINVALUE 1 MAXVALUE 9223372036854775807 START WITH 1 CACHE 1),
	"scenario_id" uuid NOT NULL,
	"ref_type" "job_ref_type" NOT NULL,
	"ref_id" uuid NOT NULL,
	"run_id" uuid,
	"step_id" text,
	"level" "job_level" NOT NULL,
	"code" text NOT NULL,
	"message" text NOT NULL,
	"data" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"created_at" timestamp (3) with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "job_events" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "llm_calls" (
	"id" uuid PRIMARY KEY NOT NULL,
	"scenario_id" uuid NOT NULL,
	"ref_type" "job_ref_type" NOT NULL,
	"ref_id" uuid NOT NULL,
	"world_id" uuid,
	"run_id" uuid,
	"report_id" uuid,
	"interview_id" uuid,
	"step_id" text,
	"role" "llm_role" NOT NULL,
	"purpose" "llm_purpose" NOT NULL,
	"provider" text NOT NULL,
	"model" text NOT NULL,
	"prompt_version" text NOT NULL,
	"attempt" smallint DEFAULT 1 NOT NULL,
	"status" "llm_call_status" NOT NULL,
	"input_tokens" integer DEFAULT 0 NOT NULL,
	"cache_read_tokens" integer DEFAULT 0 NOT NULL,
	"cache_write_tokens" integer DEFAULT 0 NOT NULL,
	"output_tokens" integer DEFAULT 0 NOT NULL,
	"reasoning_tokens" integer,
	"cost_usd" numeric(12, 6) DEFAULT 0 NOT NULL,
	"latency_ms" integer DEFAULT 0 NOT NULL,
	"finish_reason" text,
	"error_code" text,
	"prompt_text" text,
	"completion_text" text,
	"created_at" timestamp (3) with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "llm_calls_cost_ck" CHECK ("llm_calls"."cost_usd" >= 0 and "llm_calls"."cost_usd" <> 'NaN'::numeric)
);
--> statement-breakpoint
ALTER TABLE "llm_calls" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "worlds" (
	"id" uuid PRIMARY KEY NOT NULL,
	"scenario_id" uuid NOT NULL,
	"name" text NOT NULL,
	"version" smallint DEFAULT 1 NOT NULL,
	"status" "world_status" DEFAULT 'queued' NOT NULL,
	"seed" integer NOT NULL,
	"target_size" integer NOT NULL,
	"spec" jsonb,
	"spec_source" "world_spec_source" NOT NULL,
	"parent_world_id" uuid,
	"stats" jsonb,
	"progress" jsonb,
	"model_ids" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"prompt_versions" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"cost_usd" numeric(12, 6) DEFAULT 0 NOT NULL,
	"error" jsonb,
	"request_id" uuid,
	"built_at" timestamp (3) with time zone,
	"created_at" timestamp (3) with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp (3) with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "worlds_cost_ck" CHECK ("worlds"."cost_usd" >= 0 and "worlds"."cost_usd" <> 'NaN'::numeric)
);
--> statement-breakpoint
ALTER TABLE "worlds" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "agent_follows" ADD CONSTRAINT "agent_follows_world_id_worlds_id_fk" FOREIGN KEY ("world_id") REFERENCES "public"."worlds"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "agent_follows" ADD CONSTRAINT "agent_follows_run_id_runs_id_fk" FOREIGN KEY ("run_id") REFERENCES "public"."runs"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "agent_follows" ADD CONSTRAINT "agent_follows_follower_id_agents_id_fk" FOREIGN KEY ("follower_id") REFERENCES "public"."agents"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "agent_follows" ADD CONSTRAINT "agent_follows_followee_id_agents_id_fk" FOREIGN KEY ("followee_id") REFERENCES "public"."agents"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "agents" ADD CONSTRAINT "agents_world_id_worlds_id_fk" FOREIGN KEY ("world_id") REFERENCES "public"."worlds"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "communities" ADD CONSTRAINT "communities_world_id_worlds_id_fk" FOREIGN KEY ("world_id") REFERENCES "public"."worlds"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "interviews" ADD CONSTRAINT "interviews_scenario_id_scenarios_id_fk" FOREIGN KEY ("scenario_id") REFERENCES "public"."scenarios"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "interviews" ADD CONSTRAINT "interviews_run_group_id_run_groups_id_fk" FOREIGN KEY ("run_group_id") REFERENCES "public"."run_groups"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "interviews" ADD CONSTRAINT "interviews_run_id_runs_id_fk" FOREIGN KEY ("run_id") REFERENCES "public"."runs"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "interviews" ADD CONSTRAINT "interviews_agent_id_agents_id_fk" FOREIGN KEY ("agent_id") REFERENCES "public"."agents"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "entities" ADD CONSTRAINT "entities_scenario_id_scenarios_id_fk" FOREIGN KEY ("scenario_id") REFERENCES "public"."scenarios"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "facts" ADD CONSTRAINT "facts_scenario_id_scenarios_id_fk" FOREIGN KEY ("scenario_id") REFERENCES "public"."scenarios"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "facts" ADD CONSTRAINT "facts_seed_document_id_seed_documents_id_fk" FOREIGN KEY ("seed_document_id") REFERENCES "public"."seed_documents"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "relations" ADD CONSTRAINT "relations_scenario_id_scenarios_id_fk" FOREIGN KEY ("scenario_id") REFERENCES "public"."scenarios"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "relations" ADD CONSTRAINT "relations_source_entity_id_entities_id_fk" FOREIGN KEY ("source_entity_id") REFERENCES "public"."entities"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "relations" ADD CONSTRAINT "relations_target_entity_id_entities_id_fk" FOREIGN KEY ("target_entity_id") REFERENCES "public"."entities"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "exposures" ADD CONSTRAINT "exposures_run_id_runs_id_fk" FOREIGN KEY ("run_id") REFERENCES "public"."runs"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "exposures" ADD CONSTRAINT "exposures_agent_id_agents_id_fk" FOREIGN KEY ("agent_id") REFERENCES "public"."agents"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "posts" ADD CONSTRAINT "posts_world_id_worlds_id_fk" FOREIGN KEY ("world_id") REFERENCES "public"."worlds"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "posts" ADD CONSTRAINT "posts_run_id_runs_id_fk" FOREIGN KEY ("run_id") REFERENCES "public"."runs"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "posts" ADD CONSTRAINT "posts_author_agent_id_agents_id_fk" FOREIGN KEY ("author_agent_id") REFERENCES "public"."agents"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "posts" ADD CONSTRAINT "posts_run_event_id_run_events_id_fk" FOREIGN KEY ("run_event_id") REFERENCES "public"."run_events"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "posts" ADD CONSTRAINT "posts_parent_post_id_posts_id_fk" FOREIGN KEY ("parent_post_id") REFERENCES "public"."posts"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "posts" ADD CONSTRAINT "posts_root_post_id_posts_id_fk" FOREIGN KEY ("root_post_id") REFERENCES "public"."posts"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "posts" ADD CONSTRAINT "posts_quoted_post_id_posts_id_fk" FOREIGN KEY ("quoted_post_id") REFERENCES "public"."posts"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "posts" ADD CONSTRAINT "posts_origin_post_id_posts_id_fk" FOREIGN KEY ("origin_post_id") REFERENCES "public"."posts"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "reactions" ADD CONSTRAINT "reactions_run_id_runs_id_fk" FOREIGN KEY ("run_id") REFERENCES "public"."runs"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "reactions" ADD CONSTRAINT "reactions_post_id_posts_id_fk" FOREIGN KEY ("post_id") REFERENCES "public"."posts"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "reactions" ADD CONSTRAINT "reactions_agent_id_agents_id_fk" FOREIGN KEY ("agent_id") REFERENCES "public"."agents"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "reports" ADD CONSTRAINT "reports_scenario_id_scenarios_id_fk" FOREIGN KEY ("scenario_id") REFERENCES "public"."scenarios"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "reports" ADD CONSTRAINT "reports_run_group_id_run_groups_id_fk" FOREIGN KEY ("run_group_id") REFERENCES "public"."run_groups"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "agent_states" ADD CONSTRAINT "agent_states_run_id_runs_id_fk" FOREIGN KEY ("run_id") REFERENCES "public"."runs"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "agent_states" ADD CONSTRAINT "agent_states_agent_id_agents_id_fk" FOREIGN KEY ("agent_id") REFERENCES "public"."agents"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "narratives" ADD CONSTRAINT "narratives_run_id_runs_id_fk" FOREIGN KEY ("run_id") REFERENCES "public"."runs"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "run_events" ADD CONSTRAINT "run_events_run_group_id_run_groups_id_fk" FOREIGN KEY ("run_group_id") REFERENCES "public"."run_groups"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "run_events" ADD CONSTRAINT "run_events_author_agent_id_agents_id_fk" FOREIGN KEY ("author_agent_id") REFERENCES "public"."agents"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "run_groups" ADD CONSTRAINT "run_groups_scenario_id_scenarios_id_fk" FOREIGN KEY ("scenario_id") REFERENCES "public"."scenarios"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "run_groups" ADD CONSTRAINT "run_groups_world_id_worlds_id_fk" FOREIGN KEY ("world_id") REFERENCES "public"."worlds"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "run_groups" ADD CONSTRAINT "run_groups_cloned_from_id_run_groups_id_fk" FOREIGN KEY ("cloned_from_id") REFERENCES "public"."run_groups"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "run_rounds" ADD CONSTRAINT "run_rounds_run_id_runs_id_fk" FOREIGN KEY ("run_id") REFERENCES "public"."runs"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "runs" ADD CONSTRAINT "runs_run_group_id_run_groups_id_fk" FOREIGN KEY ("run_group_id") REFERENCES "public"."run_groups"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "runs" ADD CONSTRAINT "runs_world_id_worlds_id_fk" FOREIGN KEY ("world_id") REFERENCES "public"."worlds"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "runs" ADD CONSTRAINT "runs_scenario_id_scenarios_id_fk" FOREIGN KEY ("scenario_id") REFERENCES "public"."scenarios"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "seed_documents" ADD CONSTRAINT "seed_documents_scenario_id_scenarios_id_fk" FOREIGN KEY ("scenario_id") REFERENCES "public"."scenarios"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "job_events" ADD CONSTRAINT "job_events_scenario_id_scenarios_id_fk" FOREIGN KEY ("scenario_id") REFERENCES "public"."scenarios"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "llm_calls" ADD CONSTRAINT "llm_calls_scenario_id_scenarios_id_fk" FOREIGN KEY ("scenario_id") REFERENCES "public"."scenarios"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "llm_calls" ADD CONSTRAINT "llm_calls_world_id_worlds_id_fk" FOREIGN KEY ("world_id") REFERENCES "public"."worlds"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "llm_calls" ADD CONSTRAINT "llm_calls_run_id_runs_id_fk" FOREIGN KEY ("run_id") REFERENCES "public"."runs"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "llm_calls" ADD CONSTRAINT "llm_calls_report_id_reports_id_fk" FOREIGN KEY ("report_id") REFERENCES "public"."reports"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "llm_calls" ADD CONSTRAINT "llm_calls_interview_id_interviews_id_fk" FOREIGN KEY ("interview_id") REFERENCES "public"."interviews"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "worlds" ADD CONSTRAINT "worlds_scenario_id_scenarios_id_fk" FOREIGN KEY ("scenario_id") REFERENCES "public"."scenarios"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "worlds" ADD CONSTRAINT "worlds_parent_world_id_worlds_id_fk" FOREIGN KEY ("parent_world_id") REFERENCES "public"."worlds"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "follows_follower_idx" ON "agent_follows" USING btree ("world_id","follower_id");--> statement-breakpoint
CREATE INDEX "follows_followee_idx" ON "agent_follows" USING btree ("world_id","followee_id");--> statement-breakpoint
CREATE INDEX "follows_follower_agent_idx" ON "agent_follows" USING btree ("follower_id");--> statement-breakpoint
CREATE INDEX "follows_followee_agent_idx" ON "agent_follows" USING btree ("followee_id");--> statement-breakpoint
CREATE INDEX "agents_world_segment_idx" ON "agents" USING btree ("world_id","segment_id");--> statement-breakpoint
CREATE INDEX "interviews_group_idx" ON "interviews" USING btree ("run_group_id","created_at" DESC NULLS FIRST);--> statement-breakpoint
CREATE INDEX "interviews_run_idx" ON "interviews" USING btree ("run_id");--> statement-breakpoint
CREATE INDEX "interviews_scenario_idx" ON "interviews" USING btree ("scenario_id");--> statement-breakpoint
CREATE INDEX "interviews_agent_idx" ON "interviews" USING btree ("agent_id");--> statement-breakpoint
CREATE UNIQUE INDEX "interviews_request_uq" ON "interviews" USING btree ("request_id") WHERE "interviews"."request_id" is not null;--> statement-breakpoint
CREATE INDEX "entities_salience_idx" ON "entities" USING btree ("scenario_id","salience" DESC NULLS FIRST);--> statement-breakpoint
CREATE INDEX "facts_salience_idx" ON "facts" USING btree ("scenario_id","salience" DESC NULLS FIRST);--> statement-breakpoint
CREATE INDEX "facts_seed_document_idx" ON "facts" USING btree ("seed_document_id");--> statement-breakpoint
CREATE INDEX "relations_scenario_idx" ON "relations" USING btree ("scenario_id");--> statement-breakpoint
CREATE INDEX "relations_source_idx" ON "relations" USING btree ("source_entity_id");--> statement-breakpoint
CREATE INDEX "relations_target_idx" ON "relations" USING btree ("target_entity_id");--> statement-breakpoint
CREATE INDEX "exposures_agent_fk_idx" ON "exposures" USING btree ("agent_id");--> statement-breakpoint
CREATE INDEX "exposures_agent_idx" ON "exposures" USING btree ("run_id","agent_id","round" DESC NULLS FIRST);--> statement-breakpoint
CREATE INDEX "posts_run_round_platform_idx" ON "posts" USING btree ("run_id","round","platform");--> statement-breakpoint
CREATE INDEX "posts_run_seq_idx" ON "posts" USING btree ("run_id","seq" DESC NULLS FIRST);--> statement-breakpoint
CREATE INDEX "posts_run_segment_idx" ON "posts" USING btree ("run_id","author_segment_id","round");--> statement-breakpoint
CREATE INDEX "posts_root_idx" ON "posts" USING btree ("root_post_id");--> statement-breakpoint
CREATE INDEX "posts_parent_idx" ON "posts" USING btree ("parent_post_id");--> statement-breakpoint
CREATE INDEX "posts_author_idx" ON "posts" USING btree ("author_agent_id");--> statement-breakpoint
CREATE INDEX "posts_quoted_idx" ON "posts" USING btree ("quoted_post_id");--> statement-breakpoint
CREATE INDEX "posts_origin_idx" ON "posts" USING btree ("origin_post_id") WHERE "posts"."origin_post_id" is not null;--> statement-breakpoint
CREATE UNIQUE INDEX "posts_event_uq" ON "posts" USING btree ("run_id","run_event_id") WHERE "posts"."run_event_id" is not null;--> statement-breakpoint
CREATE INDEX "posts_run_event_idx" ON "posts" USING btree ("run_event_id") WHERE "posts"."run_event_id" is not null;--> statement-breakpoint
CREATE INDEX "posts_seed_idx" ON "posts" USING btree ("world_id") WHERE "posts"."run_id" is null;--> statement-breakpoint
CREATE INDEX "reactions_run_round_idx" ON "reactions" USING btree ("run_id","round");--> statement-breakpoint
CREATE INDEX "reactions_post_idx" ON "reactions" USING btree ("post_id");--> statement-breakpoint
CREATE INDEX "reactions_agent_idx" ON "reactions" USING btree ("agent_id");--> statement-breakpoint
CREATE INDEX "reports_scenario_idx" ON "reports" USING btree ("scenario_id","created_at" DESC NULLS FIRST);--> statement-breakpoint
CREATE INDEX "reports_group_idx" ON "reports" USING btree ("run_group_id");--> statement-breakpoint
CREATE UNIQUE INDEX "reports_request_uq" ON "reports" USING btree ("request_id") WHERE "reports"."request_id" is not null;--> statement-breakpoint
CREATE INDEX "agent_states_round_idx" ON "agent_states" USING btree ("run_id","round");--> statement-breakpoint
CREATE INDEX "agent_states_agent_idx" ON "agent_states" USING btree ("agent_id");--> statement-breakpoint
CREATE INDEX "narratives_run_round_idx" ON "narratives" USING btree ("run_id","round");--> statement-breakpoint
CREATE INDEX "run_events_round_idx" ON "run_events" USING btree ("run_group_id","round");--> statement-breakpoint
CREATE INDEX "run_groups_scenario_idx" ON "run_groups" USING btree ("scenario_id","created_at" DESC NULLS FIRST);--> statement-breakpoint
CREATE INDEX "run_groups_world_idx" ON "run_groups" USING btree ("world_id");--> statement-breakpoint
CREATE UNIQUE INDEX "run_groups_request_uq" ON "run_groups" USING btree ("request_id") WHERE "run_groups"."request_id" is not null;--> statement-breakpoint
CREATE INDEX "runs_active_idx" ON "runs" USING btree ("status","dispatched_at") WHERE "runs"."status" in ('queued', 'running');--> statement-breakpoint
CREATE INDEX "runs_world_idx" ON "runs" USING btree ("world_id");--> statement-breakpoint
CREATE INDEX "runs_scenario_idx" ON "runs" USING btree ("scenario_id");--> statement-breakpoint
CREATE INDEX "scenarios_updated_idx" ON "scenarios" USING btree ("updated_at" DESC NULLS FIRST);--> statement-breakpoint
CREATE UNIQUE INDEX "scenarios_example_key_uq" ON "scenarios" USING btree ("example_key") WHERE "scenarios"."example_key" is not null;--> statement-breakpoint
CREATE UNIQUE INDEX "scenarios_request_uq" ON "scenarios" USING btree ("request_id") WHERE "scenarios"."request_id" is not null;--> statement-breakpoint
CREATE INDEX "seeds_scenario_idx" ON "seed_documents" USING btree ("scenario_id","created_at");--> statement-breakpoint
CREATE INDEX "job_events_ref_idx" ON "job_events" USING btree ("ref_type","ref_id","seq");--> statement-breakpoint
CREATE INDEX "job_events_run_idx" ON "job_events" USING btree ("run_id","seq") WHERE "job_events"."run_id" is not null;--> statement-breakpoint
CREATE INDEX "job_events_scenario_idx" ON "job_events" USING btree ("scenario_id");--> statement-breakpoint
CREATE INDEX "llm_calls_run_idx" ON "llm_calls" USING btree ("run_id","created_at");--> statement-breakpoint
CREATE INDEX "llm_calls_ref_idx" ON "llm_calls" USING btree ("ref_type","ref_id");--> statement-breakpoint
CREATE INDEX "llm_calls_scenario_idx" ON "llm_calls" USING btree ("scenario_id","created_at");--> statement-breakpoint
CREATE INDEX "llm_calls_created_idx" ON "llm_calls" USING btree ("created_at" DESC NULLS FIRST);--> statement-breakpoint
CREATE INDEX "llm_calls_real_created_idx" ON "llm_calls" USING btree ("created_at" DESC NULLS FIRST) WHERE "llm_calls"."provider" <> 'mock';--> statement-breakpoint
CREATE INDEX "llm_calls_world_idx" ON "llm_calls" USING btree ("world_id") WHERE "llm_calls"."world_id" is not null;--> statement-breakpoint
CREATE INDEX "llm_calls_report_idx" ON "llm_calls" USING btree ("report_id") WHERE "llm_calls"."report_id" is not null;--> statement-breakpoint
CREATE INDEX "llm_calls_interview_idx" ON "llm_calls" USING btree ("interview_id") WHERE "llm_calls"."interview_id" is not null;--> statement-breakpoint
CREATE INDEX "worlds_scenario_idx" ON "worlds" USING btree ("scenario_id","created_at" DESC NULLS FIRST);--> statement-breakpoint
CREATE UNIQUE INDEX "worlds_request_uq" ON "worlds" USING btree ("request_id") WHERE "worlds"."request_id" is not null;