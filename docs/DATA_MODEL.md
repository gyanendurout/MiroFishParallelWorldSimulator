# Parallel World Simulator — Data Model

Status: v1.0 (2026-10-18) · Derived from `docs/design/DESIGN.md` v0.3 (§6). On conflict DESIGN wins and this file is corrected.
Audience: engineers and agents who implement `lib/db/**` without reading code. Companion specs: `docs/API.md` (wire contracts), `docs/ENGINE.md` (algorithms that read and write these tables).
Decisions this file had to make where DESIGN is silent are marked **(spec decision)**.

Contents: 1 Conventions · 2 Entity-relationship overview · 3 Enums · 4 Tables · 5 JSONB shapes · 6 Hot-query indexes · 7 Size expectations · 8 State machines · 9 Determinism and provenance · 10 Drizzle conventions · 11 Retention and deletion

---

## 1. Conventions
| Topic | Rule |
|---|---|
| Engine | PostgreSQL 15+ semantics. Production: Supabase Postgres (`DATABASE_DRIVER=postgres`). Local/tests: PGlite 0.5.x (`DATABASE_DRIVER=pglite`, embeds Postgres 17). Every feature used here works on both (no extensions). |
| Primary keys | `id uuid` holding a **UUID v7**, generated in the app by `newId()` from `lib/utils/ids.ts` and attached in Drizzle with `.$defaultFn(newId)`. No database-side default (Postgres has no built-in v7 generator). Exceptions: composite keys on `agent_states`, `run_rounds`, `exposures`, `kg_chunk_extractions`; `job_events.seq` identity. |
| Timestamps | Every wall-clock column is `timestamptz(3)`: millisecond precision is the precision of a JS `Date`, so values written by `now()` round-trip exactly and keyset cursors such as `(updated_at, id)` never skip a row **(T1.1 review)**. `created_at timestamptz(3) not null default now()`; mutable tables also have `updated_at timestamptz(3) not null default now()` maintained by Drizzle `.$onUpdate(() => new Date())`; optional instants (`started_at`, …) are nullable `timestamptz(3)`. The builders (`timestampMs`, `createdAt`, `updatedAt`) live in `lib/db/schema/columns.ts`; only `app_meta` (migration 0000) keeps plain `timestamptz`. Real (wall-clock) time only. **Simulated time is never a timestamp**: it is stored as integer minutes (`sim_minute`) since Day 1 00:00 (see ENGINE §6). |
| Naming | snake_case tables (plural) and columns; Drizzle TS properties are camelCase (`casing: "snake_case"` in the Drizzle client and `drizzle.config.ts`). Enum type names are singular snake_case. |
| JSONB | Used for flexible sub-documents only. Every JSONB column has a Zod schema in `lib/engine/schemas/` (named in §5) and is parsed at the repository boundary on read and write, except where §1.1 says otherwise. Drizzle declares them `jsonb().$type<T>()` with `T = z.infer<typeof XSchema>`. |
| Arrays | `text[]` and `uuid[]` for small denormalised lists (topics, ids). Arrays never carry foreign keys; integrity is checked by the writer. |
| Money | `numeric(12,6)` USD; Drizzle `numeric({ mode: "number" })` maps it to a JS number (values stay far below 2^53). Every `cost_usd` column has a check `<table>_cost_ck` (`cost_usd >= 0 and cost_usd <> 'NaN'`; numeric(12,6) already refuses infinities), and `runs.addCost` / `worlds.addCost` refuse a non-finite or negative delta with `VALIDATION` before any SQL **(T1.1 review)**. |
| Floats | `double precision` for every engine-computed number (states, sentiment, salience, engagement, scores). `real` (float4) is never used: it does not round-trip JS numbers and would break byte-identical mock runs (§9 rule 3). |
| Foreign keys | Always `on delete cascade` from the owning aggregate downward (scenario → … → leaf). Cross-links that are not ownership use `on delete set null` (listed per table). Every FK column leads an index (listed per table), so cascades and lookups never scan the child table; mostly-null FK columns of the append-heavy `posts` and `llm_calls` tables use partial indexes `where … is not null` **(T1.7)**. The only exceptions are three set-null cross-links on tables with a handful of rows per scenario, whose target rows are rarely deleted: `worlds.parent_world_id`, `run_groups.cloned_from_id`, `run_events.author_agent_id`. `tests/integration/db.test.ts` enforces this rule. |
| Enums | Postgres enums (§3), declared once with `pgEnum` in `lib/db/schema/enums.ts`. Adding a value = new migration (`ALTER TYPE … ADD VALUE`); values are never removed or renamed. |
| Soft delete | Not used (§11). |
| Idempotency keys | Creatable aggregates carry an optional `request_id uuid` with a partial unique index (`where request_id is not null`); API replays return the existing row (API §1.5). **(spec decision)** |
| Text limits | Enforced by Zod at the boundary, not by `varchar(n)`; columns are `text`. |

### 1.1 JSONB validation at the repository boundary (exceptions to the JSONB rule)
A failed write parse is the caller's input error (`VALIDATION`, 400, `{ issues }`, via `parseForWrite` in `lib/db/repositories/helpers.ts`); a failed read parse is a corrupt row (`INTERNAL`, `reason: corrupt_row`). Where a second parse costs more than it protects, the columns are checked once **(T1.1 review)**:

| Checked | Columns | Why |
|---|---|---|
| On write and on read | `scenarios.settings`; `worlds.spec`, `stats`; `run_groups.aggregate`; `reports.sections`, `predictions`, `verdict`, `bottom_line`, `evidence_pack`, `audit`, `progress`; `interviews.panel`, `transcript`, `answers`, `results`, `progress`; `kg_chunk_extractions.extraction` | Documents served to the API; staged extractions that `merge-entities` reads back (§4.3a) |
| On read only | `scenarios.knowledge_stats`, `progress`, `error`; `worlds.progress`, `error`; `reports.error`; `interviews.error` | Small values built by job code: progress merges are parsed in `lib/jobs/progress.ts` (`JobProgressSchema`), `error` and `knowledge_stats` come from typed values; the read parse still catches a corrupt row |
| On write only | `agents.attributes`, `persona`, `baseline`; `runs.config`, `progress`, `world_vars` (written by `runs.updateState`; replicas are inserted with the `'{}'` default); `run_groups.variant`, `config`, `estimate`; `entities.source_refs`; `relations.source_refs`; `run_rounds.metrics`; `narratives.risk` | Hot or bulk engine reads of rows the repositories validated on the way in |
| Not validated | `runs.error`; `run_groups.error`; `run_events.variables`; `communities.segment_affinity`; `worlds.model_ids`, `prompt_versions`; `reports.model_ids`; `interviews.model_ids`; `app_meta.value`; `job_events.data` (≤ 4 KB; a larger payload is replaced by `{ truncated: true, bytes }`) | Free-form maps and internal metadata; a column gains a write parse with its first repository write path |

---

## 2. Entity-relationship overview

Ownership tree (cascade direction is top-down):

```mermaid
erDiagram
  scenarios ||--o{ seed_documents : "has"
  scenarios ||--o{ entities : "knowledge"
  scenarios ||--o{ relations : "knowledge"
  scenarios ||--o{ facts : "knowledge"
  entities ||--o{ relations : "source/target"
  seed_documents ||--o{ facts : "quoted in"
  scenarios ||--o{ kg_chunk_extractions : "extraction staging"
  seed_documents ||--o{ kg_chunk_extractions : "per chunk"
  scenarios ||--o{ worlds : "builds"
  worlds ||--o{ agents : "population"
  worlds ||--o{ communities : "forum spaces"
  worlds ||--o{ agent_follows : "social graph"
  agents ||--o{ agent_follows : "follower/followee"
  worlds ||--o{ run_groups : "variants"
  run_groups ||--o{ run_events : "schedule"
  run_groups ||--o{ runs : "replicas"
  worlds ||--o{ posts : "seed post templates (run_id null)"
  runs ||--o{ posts : "run posts and seed-post copies"
  posts ||--o{ posts : "parent/root/quoted"
  runs ||--o{ reactions : "likes"
  runs ||--o{ exposures : "what each agent saw"
  runs ||--o{ agent_states : "numeric state per round"
  runs ||--o{ run_rounds : "per-round metrics"
  runs ||--o{ narratives : "narratives and risks"
  scenarios ||--o{ reports : "reports"
  run_groups ||--o{ reports : "primary group"
  runs ||--o{ interviews : "chats and panels"
  scenarios ||--o{ llm_calls : "cost ledger"
  scenarios ||--o{ job_events : "live log"
```

Read paths in one sentence each: a **scenario** owns seeds and the extracted knowledge graph; a **world** is one sampled population (agents, follows, communities, seed post templates) built from the scenario; a **run group** is one variant (events + variables + config) executed as R **runs** (replicas) over a world; each run writes posts, reactions, exposures, agent states, round metrics and narratives; **reports** read run groups; **interviews** read one run; **llm_calls** and **job_events** are the cost ledger and live log for everything.

---

## 3. Enums

All enum types live in `lib/db/schema/enums.ts`. TS union types and Zod enums are generated from the same `as const` arrays in `lib/engine/schemas/enums.ts` so DB, API and engine share one list.

| Enum type | Values (order is significant only for display) | Used by |
|---|---|---|
| `scenario_status` | `draft`, `ingesting`, `ready`, `failed` | `scenarios.status` |
| `scenario_template` | `launch_pricing`, `message_test`, `pr_crisis`, `competitor_move`, `policy_change`, `sponsorship`, `custom` | `scenarios.template` |
| `seed_kind` | `file`, `url`, `text` | `seed_documents.kind` |
| `entity_type` | `person`, `organization`, `brand`, `product`, `community`, `place`, `event`, `concept`, `metric`, `policy` | `entities.type` |
| `world_status` | `queued`, `building`, `ready`, `failed` | `worlds.status` |
| `world_spec_source` | `generated` (analyst from seeds), `library` (built-in segment library), `user` (user-defined segments), `edited` (copied from another world and edited), `example` (built-in example) | `worlds.spec_source` |
| `actor_role` | `brand`, `competitor`, `media`, `reviewer`, `retailer`, `customer_service`, `governing_body`, `forum_regular`, `athlete` | `agents.actor_role` (null for population agents) |
| `activity_tier` | `lurker`, `occasional`, `regular`, `heavy` | `agents.activity_tier` |
| `influence_tier` | `nano`, `micro`, `macro` | `agents.influence_tier` |
| `platform` | `feed`, `forum` | `posts`, `communities`, `run_events` |
| `run_status` | `queued`, `running`, `completed`, `completed_partial`, `failed`, `cancelled` | `runs.status` **and** `run_groups.status` (one shared type) **(spec decision)** |
| `partial_reason` | `cost_cap`, `group_cost_cap`, `step_budget`, `replicas_incomplete` | `runs.partial_reason` (`cost_cap`, `group_cost_cap`, `step_budget`), `run_groups.partial_reason` (`replicas_incomplete`, or the runs' reason when all agree) |
| `round_status` | `pending`, `running`, `settled` | `run_rounds.status` |
| `event_author_kind` | `narrator`, `brand`, `competitor`, `media`, `named_actor` | `run_events.author_kind` |
| `post_kind` | `seed` (world warm-up post), `event` (inserted by a run event), `post`, `reply`, `repost`, `quote` | `posts.kind` |
| `reaction_kind` | `like` | `reactions.kind` (Forum upvote = like) **(spec decision: no downvotes in MVP)** |
| `follow_origin` | `initial` (world graph), `simulated` (follow action during a run) | `agent_follows.origin` |
| `narrative_kind` | `narrative`, `risk` | `narratives.kind` |
| `narrative_stance` | `positive`, `negative`, `mixed`, `neutral` | `narratives.stance` |
| `narrative_momentum` | `rising`, `steady`, `fading` | `narratives.momentum` |
| `report_template` | `launch_pricing_memo`, `price_sensitivity`, `concept_claims`, `market_pulse`, `calibration_review` | `reports.template` (`calibration_review` is "Later"; the value exists so the enum never changes) |
| `report_status` | `queued`, `generating`, `ready`, `partial` (≥ 1 section failed, others kept), `failed` | `reports.status` |
| `interview_kind` | `chat`, `panel` | `interviews.kind` |
| `interview_status` | `active` (chat open), `queued`, `running`, `completed`, `failed` | `interviews.status` |
| `llm_role` | `agent`, `analyst`, `writer` | `llm_calls.role` |
| `llm_purpose` | `kg_extract`, `kg_merge`, `population_spec`, `persona_batch`, `seed_posts`, `agent_turn`, `memory_summary`, `narratives`, `report_section`, `report_summary`, `interview_chat`, `panel_answer`, `panel_map` | `llm_calls.purpose` |
| `llm_call_status` | `ok`, `repaired` (succeeded after one repair attempt), `fallback` (both attempts returned invalid output; deterministic fallback used — provider failures never fall back), `failed` (no fallback; error surfaced) | `llm_calls.status` |
| `job_level` | `debug`, `info`, `warn`, `error` | `job_events.level` |
| `job_ref_type` | `scenario`, `world`, `run_group`, `run`, `report`, `interview` | `job_events.ref_type`, `llm_calls.ref_type` |

Values that are deliberately **not** Postgres enums (they live inside JSONB and are validated by Zod): verdict (`go`, `conditional_go`, `limited_release`, `no_go` — `go` only when `reports.human_evidence_attached`, ENGINE §17.5), chart types, panel question types, report section ids, segment ids, evidence grades (`E1`–`E5`).

---

## 4. Tables

Column table legend: **N** = nullable (`✓` nullable, blank = `not null`). Every table not listed otherwise has `id uuid primary key` (UUID v7) and `created_at timestamptz(3) not null default now()`; these two rows are omitted below unless they differ. Every `timestamptz` below is `timestamptz(3)` (§1). "FK → x (cascade)" means `references x(id) on delete cascade`.

### 4.1 `scenarios` — one question and everything derived from it (schema file `scenarios.ts`)
| Column | Type | N | Default | Notes |
|---|---|---|---|---|
| title | text | | | Display title; defaults to the question truncated to 80 chars |
| question | text | | | 20–300 chars (Zod) |
| description | text | ✓ | | Free notes |
| template | `scenario_template` | | | Editable until the first world exists |
| status | `scenario_status` | | `'draft'` | §8.1 |
| subject_hint | text | ✓ | | Optional user-named subject ("Kestrel Apex paddle") passed to the population-spec prompt |
| seed | integer | | | Scenario base seed, 0 ≤ seed < 2^31 − 8, random at creation, editable; default world seed of the first world and default `base_seed` of every run group (paired variants, FR-EVT-06) |
| settings | jsonb | | `'{}'` | `ScenarioSettingsSchema` (§5) |
| knowledge_stale | boolean | | `false` | Set when a seed is added or deleted after a successful extraction |
| knowledge_stats | jsonb | ✓ | | `KnowledgeStatsSchema` |
| progress | jsonb | ✓ | | `JobProgressSchema` — extraction progress (chunks done/total) |
| example_key | text | ✓ | | Built-in example id (`ex1-premium-ladder`, `ex2-delisting-shock`, `ex3-value-challenger`) |
| error | jsonb | ✓ | | `ErrorInfoSchema` (last failure) |
| request_id | uuid | ✓ | | Idempotency key |
| updated_at | timestamptz | | `now()` | |

Keys and indexes: `scenarios_updated_idx (updated_at desc)` (dashboard); unique `scenarios_example_key_uq (example_key) where example_key is not null` (idempotent example loading); unique `scenarios_request_uq (request_id) where request_id is not null`.

### 4.2 `seed_documents` — extracted text of uploaded files, fetched URLs and pasted text (`seeds.ts`)
| Column | Type | N | Default | Notes |
|---|---|---|---|---|
| scenario_id | uuid | | | FK → scenarios (cascade) |
| kind | `seed_kind` | | | |
| title | text | | | File name stem, page `<title>`, or user title |
| filename | text | ✓ | | `kind = file` |
| mime_type | text | ✓ | | Detected (magic bytes), not the client's claim |
| source_url | text | ✓ | | `kind = url`, as entered |
| final_url | text | ✓ | | After ≤ 3 validated redirects |
| fetched_at | timestamptz | ✓ | | `kind = url` |
| byte_size | integer | ✓ | | Original upload or response size |
| char_count | integer | | | Of `content_text`, in UTF-16 code units (JavaScript `string.length`: a character outside the Basic Multilingual Plane, such as an emoji, counts 2), so `MAX_SEED_CHARS` is checked in the same unit |
| word_count | integer | | | Whitespace-split count |
| token_estimate | integer | | | `ceil(char_count / 4)` |
| content_text | text | | | Normalised plain text (NFC, `\r\n`→`\n`, trailing spaces and tabs of each line dropped, ≥ 3 blank lines collapsed to 2, trimmed). One normaliser (`lib/ingest/parse/text.ts`) serves uploads, URLs and pasted text, so the same text hashes alike whatever its source. Raw bytes are never stored |
| content_hash | text | | | SHA-256 hex of `content_text` |
| parse_warnings | text[] | | `'{}'` | e.g. "2 images ignored" |
| extracted_at | timestamptz | ✓ | | Set when a successful extraction included this seed |

Keys and indexes: unique `seeds_scenario_hash_uq (scenario_id, content_hash)` (duplicate seed → API `CONFLICT`); `seeds_scenario_idx (scenario_id, created_at)`. Limit: Σ `char_count` per scenario ≤ `MAX_SEED_CHARS` (300,000), checked in the insert transaction.

### 4.3 `entities` — merged knowledge-graph nodes (`knowledge.ts`)
| Column | Type | N | Default | Notes |
|---|---|---|---|---|
| scenario_id | uuid | | | FK → scenarios (cascade) |
| name | text | | | Canonical display name (most frequent surface form) |
| normalized_name | text | | | ENGINE §2.3 normalisation |
| type | `entity_type` | | | |
| aliases | text[] | | `'{}'` | Other surface forms, deduplicated |
| description | text | | `''` | ≤ 300 chars |
| mentions | integer | | `1` | Summed over merged items |
| salience | double precision | | | ENGINE §2.4 |
| source_refs | jsonb | | `'[]'` | `SourceRef[]` (≤ 5 kept, highest-salience chunks first) |
| model | text | | | Analyst model id or `mock`; `fallback` when the chunk's call fell back to the empty extraction (ENGINE §2.2) |
| prompt_version | text | | | e.g. `kg-extract@3` |

Keys and indexes: unique `entities_scenario_type_name_uq (scenario_id, type, normalized_name)`; `entities_salience_idx (scenario_id, salience desc)`. At most `MAX_ENTITIES` (2,000) rows per scenario.

### 4.3a `kg_chunk_extractions` — per-chunk extraction staging (`staging.ts`)
The output of one analyst call per chunk (ENGINE §2.2), written by the parallel `extract-batch-NN` steps and read back by `merge-entities` (ENGINE §2.3), so parallel steps never pass extractions to each other through step results. The `chunk` step deletes the scenario's rows before an extraction starts (rows of an earlier, failed extraction never mix in); `merge-entities` stores the merged graph (§4.3–4.5) and `finalize` deletes the rows (Phase 2 plan decision D4). No `id` column.
| Column | Type | N | Default | Notes |
|---|---|---|---|---|
| scenario_id | uuid | | | FK → scenarios (cascade) |
| seed_document_id | uuid | | | FK → seed_documents (cascade) |
| chunk_index | integer | | | Chunk ordinal within its seed (ENGINE §2.1) |
| extraction | jsonb | | | `KgExtractionSchema` (§5), parsed on write and on read |
| model | text | | | Analyst model id or `mock`; `fallback` when the chunk's call fell back to the empty extraction (ENGINE §2.2) |
| prompt_version | text | | | e.g. `kg-extract@1` |

Keys and indexes: primary key `kg_chunk_extractions_pk (scenario_id, seed_document_id, chunk_index)`: each chunk's row is upserted as its call returns, and a retried `extract-batch-NN` step skips chunks already staged (an upsert of the same key replaces extraction, model and prompt version); `kg_chunk_extractions_seed_idx (seed_document_id)` (seed cascades). `knowledge.listStaging` returns a scenario's rows by seed document id (UUID v7, creation order), then chunk index; `knowledge.clearStaging` deletes them.

### 4.4 `relations` — typed edges between entities (`knowledge.ts`)
| Column | Type | N | Default | Notes |
|---|---|---|---|---|
| scenario_id | uuid | | | FK → scenarios (cascade) |
| source_entity_id | uuid | | | FK → entities (cascade) |
| target_entity_id | uuid | | | FK → entities (cascade); check `source_entity_id <> target_entity_id` |
| type | text | | | snake_case verb phrase ≤ 40 chars (`competes_with`, `endorses`, `regulates`) |
| description | text | | `''` | ≤ 200 chars |
| weight | double precision | | `1` | Number of supporting extractions |
| source_refs | jsonb | | `'[]'` | `SourceRef[]` (≤ 3) |

Keys and indexes: unique `relations_uq (scenario_id, source_entity_id, target_entity_id, type)`; `relations_scenario_idx (scenario_id)`; `relations_source_idx (source_entity_id)` and `relations_target_idx (target_entity_id)` (entity cascades, neighbourhood lookups).

### 4.5 `facts` — atomic statements used for the world brief (`knowledge.ts`)
| Column | Type | N | Default | Notes |
|---|---|---|---|---|
| scenario_id | uuid | | | FK → scenarios (cascade) |
| statement | text | | | ≤ 300 chars, declarative, self-contained |
| entity_ids | uuid[] | | `'{}'` | Entities the fact is about |
| seed_document_id | uuid | ✓ | | FK → seed_documents (**set null**: deleting a seed leaves facts until re-extraction; the graph is flagged stale) |
| chunk_index | integer | | | |
| quote | text | | | ≤ 300 chars verbatim from the chunk |
| confidence | double precision | | | 0–1 (model self-rating, clamped) |
| salience | double precision | | | Mean salience of `entity_ids` × confidence |

Keys and indexes: `facts_salience_idx (scenario_id, salience desc)`; `facts_seed_document_idx (seed_document_id)` (the set-null on seed delete).

### 4.6 `worlds` — one sampled population over a scenario (`worlds.ts`)
| Column | Type | N | Default | Notes |
|---|---|---|---|---|
| scenario_id | uuid | | | FK → scenarios (cascade) |
| name | text | | | "World A v1 · seed 42" (letter per lineage, version per rebuild) |
| version | smallint | | `1` | World version: a rebuild of a world that has run groups creates a copy with `version = parent.version + 1`; runs always reference the exact version they ran on |
| status | `world_status` | | `'queued'` | §8.2 |
| seed | integer | | | World seed, 0 ≤ seed < 2^31 (ENGINE §1) |
| target_size | integer | | | N, 20–`MAX_AGENTS` (300); excludes named actors |
| spec | jsonb | ✓ | | `PopulationSpecSchema`; null until step `population-spec` completes |
| spec_source | `world_spec_source` | | | |
| parent_world_id | uuid | ✓ | | FK → worlds (**set null**); set for edited or regenerated worlds |
| stats | jsonb | ✓ | | `WorldStatsSchema` (diversity audit, graph statistics) |
| progress | jsonb | ✓ | | `JobProgressSchema` |
| model_ids | jsonb | | `'{}'` | `{ analyst, agent }` model ids used |
| prompt_versions | jsonb | | `'{}'` | `{ populationSpec, persona, seedPosts }` |
| cost_usd | numeric(12,6) | | `0` | Sum of this world's `llm_calls` |
| error | jsonb | ✓ | | `ErrorInfoSchema` |
| request_id | uuid | ✓ | | Idempotency key |
| built_at | timestamptz | ✓ | | When status became `ready` |
| updated_at | timestamptz | | `now()` | |

Keys and indexes: `worlds_scenario_idx (scenario_id, created_at desc)`; unique `worlds_request_uq (request_id) where request_id is not null`.

### 4.7 `agents` — persona agents and named actors (`agents.ts`)
| Column | Type | N | Default | Notes |
|---|---|---|---|---|
| world_id | uuid | | | FK → worlds (cascade) |
| index | integer | | | 0-based sampling order: population agents `0..N-1`, named actors `N..N+A-1` |
| segment_id | text | ✓ | | Segment id from the spec; null for named actors |
| actor_role | `actor_role` | ✓ | | Null for population agents. "Named actor" ⇔ `actor_role is not null` |
| name | text | | | Model-written (or spec-given for actors) |
| handle | text | | | `@` + 3–20 `[a-z0-9_]` chars, unique per world (suffix `_2`, `_3` on collision) |
| activity_tier | `activity_tier` | | | Sampled (ENGINE §4) |
| influence_tier | `influence_tier` | | | Sampled |
| attributes | jsonb | | | `AgentAttributesSchema` — every sampled numeric/categorical attribute |
| persona | jsonb | | | `PersonaProfileSchema` — model-written narrative fields |
| baseline | jsonb | | | `AgentBaselineSchema` — round-0 state |
| system_prompt | text | | | Full rendered prefix (shared world block + persona block), reused verbatim by every turn and interview |
| system_prompt_hash | text | | | SHA-256 hex of `system_prompt` |
| prompt_tokens | integer | | | Estimated tokens of `system_prompt` (`ceil(chars/4)`); must be ≥ 512 |
| seed | integer | | | Stream seed used for this agent's sampling (diagnostics) |
| model | text | | | Persona model id, `mock`, or `spec` (actors written from the spec) |
| prompt_version | text | | | e.g. `persona@2` |

Keys and indexes: unique `agents_world_index_uq (world_id, index)`; unique `agents_world_handle_uq (world_id, handle)`; `agents_world_segment_idx (world_id, segment_id)`.

### 4.8 `agent_follows` — directed follow edges (`agents.ts`)
| Column | Type | N | Default | Notes |
|---|---|---|---|---|
| world_id | uuid | | | FK → worlds (cascade) |
| run_id | uuid | ✓ | | FK → runs (cascade). Null = initial world graph; non-null = created by a follow action in that run (never visible to other runs) |
| follower_id | uuid | | | FK → agents (cascade) |
| followee_id | uuid | | | FK → agents (cascade); check `follower_id <> followee_id` |
| origin | `follow_origin` | | | `initial` iff `run_id is null` |
| round | smallint | | `0` | Round the follow happened (0 for initial) |

Keys and indexes: unique `follows_uq (run_id, follower_id, followee_id) nulls not distinct`; `follows_follower_idx (world_id, follower_id)`; `follows_followee_idx (world_id, followee_id)`; `follows_follower_agent_idx (follower_id)` and `follows_followee_agent_idx (followee_id)` (agent cascades). A run's effective graph = initial edges ∪ edges with `run_id = this run`.

### 4.9 `communities` — Forum spaces (`agents.ts`)
| Column | Type | N | Default | Notes |
|---|---|---|---|---|
| world_id | uuid | | | FK → worlds (cascade) |
| slug | text | | | kebab-case, unique per world (`gear-talk`) |
| name | text | | | "Gear Talk" |
| description | text | | | ≤ 200 chars |
| topic_tags | text[] | | `'{}'` | Lowercase slugs used for relevance (ENGINE §8) |
| segment_affinity | jsonb | | `'{}'` | `Record<segmentId, number 0..1>` |
| member_count | integer | | `0` | Denormalised count |

Membership is stored on the agent (`agents.attributes.communities: string[]` of slugs) so that sampled content is id-free and byte-comparable. **(spec decision)** Keys: unique `communities_world_slug_uq (world_id, slug)`.

### 4.10 `run_groups` — one variant executed as R replicas (`runs.ts`)
| Column | Type | N | Default | Notes |
|---|---|---|---|---|
| scenario_id | uuid | | | FK → scenarios (cascade); denormalised for listing |
| world_id | uuid | | | FK → worlds (cascade) |
| label | text | | | Variant label, 1–40 chars, required ("$219", "Response A") |
| variant | jsonb | | | `VariantSchema` (label, description, world-variable overrides) |
| config | jsonb | | | `RunConfigSchema` (schedule, replicas, maxActivePerRound, models, maxCostUsd, maxGroupCostUsd) |
| base_seed | integer | | | Default `scenarios.seed` (variants paired by default); 0 ≤ base_seed < 2^31 − 8; replica i uses `base_seed + i` |
| replicas | smallint | | | 1–7 |
| status | `run_status` | | `'queued'` | §8.3 (group rules) |
| partial_reason | `partial_reason` | ✓ | | Set with `completed_partial` |
| auto_report | boolean | | `true` | Emit the report job when the last replica finishes |
| aggregate | jsonb | ✓ | | `GroupAggregateSchema` — median/p10/p90 per metric per round |
| estimate | jsonb | | | `CostEstimateSchema` computed at creation |
| cost_usd | numeric(12,6) | | `0` | Σ runs.cost_usd |
| cloned_from_id | uuid | ✓ | | FK → run_groups (**set null**) — "Create variant" source |
| error | jsonb | ✓ | | |
| request_id | uuid | ✓ | | Idempotency key |
| started_at, completed_at | timestamptz | ✓ | | |
| updated_at | timestamptz | | `now()` | |

Keys and indexes: `run_groups_scenario_idx (scenario_id, created_at desc)`; `run_groups_world_idx (world_id)`; unique `run_groups_request_uq (request_id) where request_id is not null`.

### 4.11 `runs` — one replica (`runs.ts`)
| Column | Type | N | Default | Notes |
|---|---|---|---|---|
| run_group_id | uuid | | | FK → run_groups (cascade) |
| world_id | uuid | | | FK → worlds (cascade); denormalised |
| scenario_id | uuid | | | FK → scenarios (cascade); denormalised for cost queries |
| replica_index | smallint | | | 0..replicas−1 |
| seed | integer | | | `base_seed + replica_index` |
| status | `run_status` | | `'queued'` | §8.3 |
| partial_reason | `partial_reason` | ✓ | | `cost_cap`, `group_cost_cap` or `step_budget` |
| config | jsonb | | | Copy of the group config with the per-replica `maxCostUsd` |
| world_vars | jsonb | | `'{}'` | Current world variables (variant overrides + applied events), `Record<string, string \| number \| boolean>` |
| current_round | smallint | | `0` | Last fully settled round (resume point) |
| total_rounds | smallint | | | Length of the schedule |
| cancel_requested | boolean | | `false` | Set by `cancelRunGroup`, which also marks the run `cancelled` at once (optimistic cancel); checked at every step boundary |
| dispatched_at | timestamptz | ✓ | | Set when the dispatcher emitted `run/replica.requested` (concurrency gate, API §6.4); reset to null on resume |
| dispatch_count | smallint | | `0` | Times the dispatcher claimed this replica; the event id `run-replica:<runId>:<count>` makes re-announcements idempotent and `count > 1` marks a resume (API §6.4) |
| progress | jsonb | | | `RunProgressSchema` (API §5) |
| cost_usd | numeric(12,6) | | `0` | Σ this run's `llm_calls.cost_usd` |
| llm_call_count | integer | | `0` | |
| digest | text | ✓ | | SHA-256 of the canonical run export, written at `finalize` (§9) |
| error | jsonb | ✓ | | `ErrorInfoSchema` |
| started_at, completed_at | timestamptz | ✓ | | |
| updated_at | timestamptz | | `now()` | |

Keys and indexes: unique `runs_group_replica_uq (run_group_id, replica_index)`; partial `runs_active_idx (status, dispatched_at) where status in ('queued','running')` (global concurrent-run cap and FIFO dispatch); `runs_world_idx (world_id)`; `runs_scenario_idx (scenario_id)` (scenario cascades).

### 4.12 `run_events` — scheduled interventions shared by all replicas of a group (`runs.ts`)
| Column | Type | N | Default | Notes |
|---|---|---|---|---|
| run_group_id | uuid | | | FK → run_groups (cascade) |
| ordinal | smallint | | | 0-based order within the group (ties at the same minute apply in ordinal order) |
| sim_minute | integer | | | Event time, minutes since Day 1 00:00 |
| round | smallint | | | Round whose window contains `sim_minute` (ENGINE §6); validated against the schedule |
| author_kind | `event_author_kind` | | | |
| author_agent_id | uuid | ✓ | | FK → agents (**set null**); the named actor that "posts" the event, when any |
| author_label | text | | | Display name when no agent ("Courtside News", "Narrator") |
| platform | `platform` | | | |
| community_slug | text | ✓ | | Required when `platform = forum` |
| title | text | | | ≤ 80 chars, shown in the timeline |
| content | text | | | ≤ 800 chars; `{{var}}` placeholders are rendered from `runs.world_vars` at apply time |
| about_subject | boolean | | `true` | Counts as subject exposure (ENGINE §8.5) |
| sentiment | double precision | | | Stance of the event post toward the subject, −1..1 (default by author kind: brand 0.6, competitor −0.2, others 0) |
| variables | jsonb | | `'{}'` | World-variable changes applied before the post, e.g. `{ "price": 219 }` |
| reach_boost | double precision | | `1.5` | Feed-score multiplier for the event post (1–3) |
| target_segments | text[] | | `'{}'` | Empty = everyone; else the boost applies only to these segments |

Keys and indexes: unique `run_events_uq (run_group_id, ordinal)`; `run_events_round_idx (run_group_id, round)`.

### 4.13 `posts` — seed post templates (world-level) and run posts, including the seed-post copies of each run (`posts.ts`)
| Column | Type | N | Default | Notes |
|---|---|---|---|---|
| world_id | uuid | | | FK → worlds (cascade) |
| run_id | uuid | ✓ | | FK → runs (cascade); null only for the world-level seed **templates** (`kind = seed`); every run reads its own copies |
| round | smallint | | | 0 for seed posts (templates and run copies) |
| seq | integer | | | Deterministic reference number, unique per `(world_id, run_id)`: seed posts `1..K` (a run copy keeps the seq of its template); run posts `round·100000 + 1 + 4·agentIndex + actionIndex`; event posts `round·100000 + 90000 + ordinal` (ENGINE §12.1). Used in digests, mock citations and as an upsert key |
| sim_minute | integer | | | Simulated time (seed posts: −1,440 … −1 = the day before Day 1 09:00) |
| platform | `platform` | | | |
| kind | `post_kind` | | | |
| community_slug | text | ✓ | | Forum only |
| author_agent_id | uuid | ✓ | | FK → agents (cascade); null only for narrator events |
| author_label | text | ✓ | | Narrator display name |
| author_segment_id | text | ✓ | | Denormalised for segment filters (null for actors and narrator) |
| run_event_id | uuid | ✓ | | FK → run_events (cascade) |
| parent_post_id | uuid | ✓ | | FK → posts (cascade); reply target |
| root_post_id | uuid | ✓ | | FK → posts (cascade); thread root (null when the post is a root) |
| quoted_post_id | uuid | ✓ | | FK → posts (cascade); repost / quote target |
| origin_post_id | uuid | ✓ | | FK → posts (**set null**); set only on a run copy of a seed post: the world template it was materialised from |
| title | text | ✓ | | Forum thread roots only (`platform = forum`, no parent), ≤ 120 chars (cross-lane addendum G12) |
| content | text | | | ≤ 280 (feed) / ≤ 800 (forum) chars; empty string allowed only for `repost` |
| sentiment | double precision | | | Self-tagged, −1..1 toward the subject |
| topics | text[] | | `'{}'` | ≤ 5 lowercase slugs |
| mentions_subject | boolean | | | Model flag OR deterministic alias match (ENGINE §12) |
| brand_mentions | text[] | | `'{}'` | Brand keys mentioned: `subject` and competitor keys (share of voice) |
| author_intent | double precision | ✓ | | Author's intent at creation (FJ intent signal) |
| like_count, reply_count, repost_count, quote_count, exposure_count | integer | | `0` | Engagement counters (ENGINE §12.3); `like_count = base_like_count +` the run's reactions |
| base_like_count | smallint | | `0` | Synthetic initial likes of a seed post (ENGINE §5.4), set on the template and copied to every run copy so a recount keeps them; 0 on every other post |
| engagement | double precision | | `0` | E = like_count + 2·replies + 3·reposts + 3·quotes, refreshed at settle |
| hot_score | double precision | ✓ | | Forum roots only, refreshed at settle |

Keys and indexes: unique `posts_seq_uq (world_id, run_id, seq) nulls not distinct`; **hot** `posts_run_round_platform_idx (run_id, round, platform)`; `posts_run_seq_idx (run_id, seq desc)` (browser pagination); `posts_run_segment_idx (run_id, author_segment_id, round)`; `posts_root_idx (root_post_id)`; `posts_parent_idx (parent_post_id)`; `posts_quoted_idx (quoted_post_id)`; `posts_author_idx (author_agent_id)` (agent cascades); partial `posts_origin_idx (origin_post_id) where origin_post_id is not null`; partial unique `posts_origin_uq (run_id, origin_post_id) where origin_post_id is not null` (a template is copied at most once per run; the conflict arbiter of `posts.materializeSeeds`); partial unique `posts_event_uq (run_id, run_event_id) where run_event_id is not null` (an event is applied once per run); partial `posts_run_event_idx (run_event_id) where run_event_id is not null` (run-event cascades); partial `posts_seed_idx (world_id) where run_id is null` (template reads); check posts_title_ck (title only on forum thread roots, ≤ 120 chars); check posts_origin_ck (`origin_post_id is null or (run_id is not null and kind = 'seed')`: only a run copy of a seed post points at a template).

**Seed posts are materialised per run** (ruling 2026-10-19, T1.1 review): the world-level rows with `run_id is null` are templates only. At run `init` (Phase 2) `posts.materializeSeeds(runId)` copies every template of the run's world (`posts.listTemplates(worldId)` reads them) into the run with one `INSERT … SELECT … ON CONFLICT (run_id, origin_post_id) WHERE origin_post_id IS NOT NULL DO NOTHING` (arbiter `posts_origin_uq`; `run_id` set, `kind = seed`, `round = 0`, same `seq`, counters copied, the copy's `base_like_count` = the template's `like_count` — one source of truth, the world build writes both equal — and `origin_post_id` = the template); a second call inserts nothing, so a resumed `init` keeps the copies and their counters. Replies, reactions, exposures and engagement counters always point at the copy in the run, so a run never writes a row that another run reads: `posts.recountCounters` and `posts.setHotScores` only update rows of the given run, and `posts.listInRounds` returns the rows of that run alone (its seed copies are its round-0 posts).

### 4.14 `reactions` — likes (Feed) and upvotes (Forum) (`posts.ts`)
| Column | Type | N | Default | Notes |
|---|---|---|---|---|
| run_id | uuid | | | FK → runs (cascade) |
| round | smallint | | | |
| post_id | uuid | | | FK → posts (cascade) |
| agent_id | uuid | | | FK → agents (cascade) |
| kind | `reaction_kind` | | `'like'` | |

Keys and indexes: unique `reactions_uq (run_id, post_id, agent_id, kind)` (a second like is a no-op); `reactions_run_round_idx (run_id, round)`; `reactions_post_idx (post_id)` (likes per post at recount, post cascades); `reactions_agent_idx (agent_id)` (agent cascades).

### 4.15 `exposures` — what each agent saw in each round, compact (`posts.ts`)
| Column | Type | N | Default | Notes |
|---|---|---|---|---|
| run_id | uuid | | | FK → runs (cascade) |
| round | smallint | | | |
| agent_id | uuid | | | FK → agents (cascade) |
| post_ids | uuid[] | | `'{}'` | Feed items in rank order (≤ 8) |
| thread_ids | uuid[] | | `'{}'` | Forum thread roots in rank order (≤ 5) |
| seen_reply_ids | uuid[] | | `'{}'` | Replies shown inside those threads (≤ 2 per thread) |
| subject_exposed | boolean | | | Any exposed item counts as subject exposure (ENGINE §8.5) |
| subject_item_count | smallint | | `0` | |
| new_item_count | smallint | | `0` | Items never shown to this agent before |

Primary key `(run_id, round, agent_id)` (**hot**: run+round+agent). Secondary `exposures_agent_idx (run_id, agent_id, round desc)` (memory: last 6 exposures) and `exposures_agent_fk_idx (agent_id)` (agent cascades). No `id` column. **(spec decision)**

### 4.16 `agent_states` — numeric state per agent per round (`runs.ts`)
| Column | Type | N | Default | Notes |
|---|---|---|---|---|
| run_id | uuid | | | FK → runs (cascade) |
| agent_id | uuid | | | FK → agents (cascade) |
| round | smallint | | | 0 = baseline row written at `init` |
| awareness, sentiment, intent, confidence | double precision | | | Final blended state after the round (ENGINE §10) |
| stance_text | text | | | ≤ 200 chars; carried forward when the agent is inactive |
| aware | boolean | | | `awareness ≥ 0.5` |
| evidence | smallint | ✓ | | Model's discrete evidence label −2..+2 (active rounds only) |
| llm_awareness, llm_sentiment, llm_intent | double precision | ✓ | | Model self-report after drift guard (active rounds only) |
| fj_sentiment, fj_intent | double precision | ✓ | | Numeric FJ result (exposed rounds only) |
| shadow_awareness, shadow_sentiment, shadow_intent | double precision | | | Numeric-only baseline trajectory (no LLM blending) for the audit panel |
| active | boolean | | `false` | Took an LLM turn this round |
| exposed | boolean | | `false` | Had ≥ 1 exposure this round |
| last_active_round | smallint | ✓ | | |
| active_turns | smallint | | `0` | Cumulative LLM turns (memory refresh cadence) |
| turn_status | `llm_call_status` | ✓ | | Status of this round's turn call |
| inner_thought | text | ✓ | | ≤ 200 chars (diagnostics; never shown to other agents) |
| memory_note | text | ✓ | | ≤ 200 chars, from the turn |
| memory_summary | text | ✓ | | ≤ 120 words; written only on refresh rounds; latest non-null row is current |

Primary key `(run_id, agent_id, round)` (**hot**: run+agent+round). Secondary `agent_states_round_idx (run_id, round)` (metrics) and `agent_states_agent_idx (agent_id)` (agent cascades). No `id` column. `agentStates.listByRound` returns the rows of a round in agent `index` order (§9 rule 4), joined through `agents`.

### 4.17 `run_rounds` — per-round bookkeeping and metrics (`runs.ts`)
| Column | Type | N | Default | Notes |
|---|---|---|---|---|
| run_id | uuid | | | FK → runs (cascade) |
| round | smallint | | | 0..total_rounds; round 0 is the baseline row written by `init` (`hours = 0`, baseline metrics) |
| sim_start_minute | integer | | | Round window start |
| hours | double precision | | | Round length |
| status | `round_status` | | `'pending'` | §8.3 |
| active_count | smallint | | `0` | Agents selected for LLM turns |
| planned_batches, completed_batches | smallint | | `0` | Resume bookkeeping |
| llm_calls | integer | | `0` | |
| cost_usd | numeric(12,6) | | `0` | |
| metrics | jsonb | ✓ | | `RoundMetricsSchema` (ENGINE §13); written by `round-{r}-settle` |
| started_at, settled_at | timestamptz | ✓ | | |

Primary key `(run_id, round)`. No `id` column.

### 4.18 `narratives` — narratives and emerging risks (`runs.ts`)
| Column | Type | N | Default | Notes |
|---|---|---|---|---|
| run_id | uuid | | | FK → runs (cascade) |
| round | smallint | | | As-of round (4, 8, …, final) |
| kind | `narrative_kind` | | | |
| ordinal | smallint | | | 0-based, by share of posts desc |
| title | text | | | ≤ 80 chars |
| summary | text | | | ≤ 400 chars |
| stance | `narrative_stance` | | | |
| segments_driving | text[] | | `'{}'` | Segment ids (validated against the spec) |
| representative_post_ids | uuid[] | | `'{}'` | 1–5 ids, each validated to exist in this run (its seed-post copies included) |
| momentum | `narrative_momentum` | | | |
| share_of_posts | double precision | | | 0–1 of window posts the analyst assigned to it |
| risk | jsonb | ✓ | | `RiskAssessmentSchema` for `kind = risk` |
| model, prompt_version | text | | | |
| seed | integer | | | Run seed (mock determinism) |

Keys: unique `narratives_uq (run_id, round, kind, ordinal)`; `narratives_run_round_idx (run_id, round)`.

### 4.19 `reports` (`reports.ts`)
| Column | Type | N | Default | Notes |
|---|---|---|---|---|
| scenario_id | uuid | | | FK → scenarios (cascade) |
| run_group_id | uuid | | | FK → run_groups (cascade) — the primary group; the **baseline** in comparison mode |
| compare_run_group_ids | uuid[] | | `'{}'` | Other groups (0–3) in letter order B, C, D; existence checked at evidence-pack time |
| template | `report_template` | | | |
| status | `report_status` | | `'queued'` | §8.4 |
| title | text | | | Writer title (finding-style), fallback = scenario question |
| sections | jsonb | | `'[]'` | `ReportSection[]` incl. per-section status (ENGINE §17) |
| predictions | jsonb | | `'[]'` | `Prediction[]` |
| verdict | jsonb | ✓ | | `VerdictSchema` (decision templates only) |
| bottom_line | jsonb | ✓ | | `BottomLineSchema` (non-verdict templates) |
| evidence_pack | jsonb | ✓ | | `EvidencePackSchema` (typically 100–400 KB) |
| evidence_hash | text | ✓ | | SHA-256 of the canonical pack |
| audit | jsonb | ✓ | | `ReportAuditSchema` ("How this report was built") |
| markdown | text | ✓ | | Cached Markdown export, invalidated on any section change |
| progress | jsonb | ✓ | | `JobProgressSchema` — generation phase and sections done/total (API §5.1) |
| is_mock | boolean | | | True when any call used the mock provider |
| human_evidence_attached | boolean | | `false` | True only when human (E1–E3) evidence is attached; always false in the MVP, so verdicts are capped at `conditional_go` |
| model_ids | jsonb | | `'{}'` | `{ writer, analyst }` |
| prompt_version | text | | | |
| seed | integer | | | Primary group's base seed |
| cost_usd | numeric(12,6) | | `0` | |
| error | jsonb | ✓ | | |
| request_id | uuid | ✓ | | Idempotency key |
| started_at, completed_at | timestamptz | ✓ | | |
| updated_at | timestamptz | | `now()` | |

Keys and indexes: `reports_scenario_idx (scenario_id, created_at desc)`; `reports_group_idx (run_group_id)`; unique `reports_request_uq (request_id) where request_id is not null`.

### 4.20 `interviews` — single-agent chats and panel surveys (`interviews.ts`)
| Column | Type | N | Default | Notes |
|---|---|---|---|---|
| scenario_id | uuid | | | FK → scenarios (cascade) |
| run_group_id | uuid | | | FK → run_groups (cascade) |
| run_id | uuid | | | FK → runs (cascade) — the replica interviewed (default replica 0). Interviews read persona, final state and memory only; they never write `agent_states`, `posts` or any run table |
| kind | `interview_kind` | | | |
| status | `interview_status` | | | chat starts `active`; panel starts `queued` |
| agent_id | uuid | ✓ | | FK → agents (cascade); chat only |
| title | text | | | Chat: agent name; panel: user title |
| panel | jsonb | ✓ | | `PanelDefinitionSchema` (questions, selection rule) |
| agent_ids | uuid[] | | `'{}'` | Panel members, resolved at creation |
| transcript | jsonb | | `'[]'` | `ChatTurn[]` (chat) |
| answers | jsonb | | `'[]'` | `PanelAnswerRecord[]` (panel; text + mapped value per agent × question) |
| results | jsonb | ✓ | | `PanelResultsSchema` (aggregates, PSM, Gabor-Granger, MaxDiff) |
| progress | jsonb | ✓ | | `JobProgressSchema` (`done` answers of `total`) |
| model_ids | jsonb | | `'{}'` | `{ agent, analyst }` |
| prompt_version | text | | | |
| seed | integer | | | Run seed (mock determinism, Gabor-Granger start prices) |
| seed_ordinal | integer | ✓ | | Panel only: the panel's ordinal among its replica's panels (0, 1, …), assigned once at creation (`interviews.nextPanelOrdinal`) and keyed into every panel random stream (selection, ladder order, MaxDiff design, bootstrap, mock values), so a panel's draws never depend on id order or on panels created later |
| cost_usd | numeric(12,6) | | `0` | |
| error | jsonb | ✓ | | |
| request_id | uuid | ✓ | | Idempotency key (panels) |
| updated_at | timestamptz | | `now()` | |

Keys and indexes: `interviews_group_idx (run_group_id, created_at desc)`; `interviews_run_idx (run_id)`; `interviews_scenario_idx (scenario_id)` (scenario cascades); `interviews_agent_idx (agent_id)` (agent cascades); unique `interviews_request_uq (request_id) where request_id is not null`; unique `interviews_panel_ordinal_uq (run_id, seed_ordinal) where seed_ordinal is not null` (two concurrent creations cannot share an ordinal; the loser's insert fails with a unique violation and the caller retries). The chat's 40-user-turn cap is enforced by the conditional append `interviews.appendUserTurn` (one transaction that locks the row, counts the user turns and appends only while fewer than 40 exist), so two concurrent messages cannot both pass it.

### 4.21 `llm_calls` — one row per model call attempt (cost ledger) (`telemetry.ts`)
| Column | Type | N | Default | Notes |
|---|---|---|---|---|
| scenario_id | uuid | | | FK → scenarios (cascade) |
| ref_type | `job_ref_type` | | | Owner kind |
| ref_id | uuid | | | Owner id |
| world_id | uuid | ✓ | | FK → worlds (cascade) |
| run_id | uuid | ✓ | | FK → runs (cascade) |
| report_id | uuid | ✓ | | FK → reports (cascade) |
| interview_id | uuid | ✓ | | FK → interviews (cascade) |
| step_id | text | ✓ | | Step name (`round-07-batch-02`) or `route:/api/interviews` |
| role | `llm_role` | | | |
| purpose | `llm_purpose` | | | |
| provider | text | | | `anthropic`, `openai`, `openrouter`, `mock` |
| model | text | | | Exact model id sent |
| prompt_version | text | | | |
| attempt | smallint | | `1` | 1 = first call, 2 = repair call |
| status | `llm_call_status` | | | |
| input_tokens | integer | | `0` | Uncached input |
| cache_read_tokens, cache_write_tokens | integer | | `0` | |
| output_tokens | integer | | `0` | Includes reasoning |
| reasoning_tokens | integer | ✓ | | When the provider reports it |
| cost_usd | numeric(12,6) | | `0` | ENGINE §16 formula |
| latency_ms | integer | | `0` | Mock: 0 |
| finish_reason | text | ✓ | | |
| error_code | text | ✓ | | `schema_invalid`, `rate_limited`, `timeout`, `refusal`, `max_tokens`, `provider_error`, `aborted` (the caller's signal fired; status `failed`) |
| prompt_text, completion_text | text | ✓ | | Only when `LOG_PROMPTS=true`; otherwise always null |

Keys and indexes: **hot** `llm_calls_run_idx (run_id, created_at)`; `llm_calls_ref_idx (ref_type, ref_id)`; `llm_calls_scenario_idx (scenario_id, created_at)`; `llm_calls_created_idx (created_at desc)` (spend summaries); partial `llm_calls_real_created_idx (created_at desc) where provider <> 'mock'` (health report: the latest real-provider outcomes stay one short index scan when every row is a mock call); partial `llm_calls_world_idx (world_id)`, `llm_calls_report_idx (report_id)` and `llm_calls_interview_idx (interview_id)`, each `where … is not null` (cascades). Invariant: `runs.cost_usd >= Σ llm_calls.cost_usd where run_id = runs.id` (− $0.0001), equal unless a ledger write failed. The ledger sink writes each row with a pre-assigned id (`llmCalls.insertOnce`, `ON CONFLICT (id) DO NOTHING`, charging only the rows it inserted) and retries a failed write once; when the retry fails too, the job step's warning handler writes a `warn` job event `llm.ledger_write_failed` `{ costUsd, model, attempt, errorMessage }` and still charges the cost (and one call) to the run and its group, or to the world, so caps never undercount. Every difference is explained by those events (the warning's charge has its own retry; if a write reported as failed had in fact committed, the cost is counted twice, which `>=` allows); the same holds for `worlds.cost_usd` and `runs.llm_call_count`.

### 4.22 `job_events` — structured live log (`telemetry.ts`)
| Column | Type | N | Default | Notes |
|---|---|---|---|---|
| seq | bigint | | identity | Primary key, `generated always as identity`; cursor for log polling (no separate `id` column) |
| scenario_id | uuid | | | FK → scenarios (cascade) |
| ref_type | `job_ref_type` | | | |
| ref_id | uuid | | | |
| run_id | uuid | ✓ | | Denormalised for the run log drawer (no FK; cascades through scenario) |
| step_id | text | ✓ | | |
| level | `job_level` | | | |
| code | text | | | Dotted event code (API §6.2) |
| message | text | | | Human-readable, no secrets, no prompt text |
| data | jsonb | | `'{}'` | Small structured payload (≤ 4 KB) |

Keys and indexes: **hot** `job_events_ref_idx (ref_type, ref_id, seq)`; `job_events_run_idx (run_id, seq) where run_id is not null`; `job_events_scenario_idx (scenario_id)` (scenario cascades); primary key `seq`.

---

## 5. JSONB shapes

Zod schemas live in `lib/engine/schemas/*.ts` and are the single source; TS types are `z.infer<>` of them. Shapes produced by the model have a second, constraint-free **`*LLMSchema`** used only for `Output.object` (ENGINE §0.3); what is stored is always the strict `*Schema`. Times inside JSONB are ISO-8601 strings; simulated times are integer minutes.

| Column | Zod schema (file) | Defined in |
|---|---|---|
| `scenarios.settings` | `ScenarioSettingsSchema` (`scenario.ts`) | below |
| `scenarios.progress` | `JobProgressSchema` (`common.ts`) | below |
| `scenarios.knowledge_stats` | `KnowledgeStatsSchema` (`knowledge.ts`) | below |
| `*.error` | `ErrorInfoSchema` (`common.ts`) | below |
| `entities.source_refs`, `relations.source_refs` | `SourceRefSchema.array()` (`knowledge.ts`) | below |
| `kg_chunk_extractions.extraction` | `KgExtractionSchema` (`knowledge.ts`) | ENGINE §2.2 |
| `worlds.spec` | `PopulationSpecSchema` (`population.ts`) | ENGINE §3.1 |
| `worlds.stats` | `WorldStatsSchema` (`world.ts`) | below |
| `worlds.progress` | `JobProgressSchema` | below |
| `agents.attributes` | `AgentAttributesSchema` (`agent.ts`) | below; sampling in ENGINE §4 |
| `agents.persona` | `PersonaProfileSchema` (`agent.ts`) | below; prompt in ENGINE §4.3 |
| `agents.baseline` | `AgentBaselineSchema` (`agent.ts`) | below |
| `communities.segment_affinity` | `z.record(z.string(), z.number().min(0).max(1))` | — |
| `run_groups.variant` | `VariantSchema` (`run.ts`) | below |
| `run_groups.config`, `runs.config` | `RunConfigSchema` (`run.ts`) | below |
| `run_groups.estimate` | `CostEstimateSchema` (`cost.ts`) | below; formula ENGINE §16 |
| `run_groups.aggregate` | `GroupAggregateSchema` (`metrics.ts`) | below; ENGINE §15 |
| `runs.world_vars`, `run_events.variables` | `WorldVarsSchema` = `z.record(z.string().regex(/^[a-z][a-z0-9_]{0,31}$/), z.union([z.string().max(80), z.number(), z.boolean()]))` | — |
| `runs.progress` | `RunProgressSchema` (`progress.ts`) | API §5.1 |
| `run_rounds.metrics` | `RoundMetricsSchema` (`metrics.ts`) | ENGINE §13.3 |
| `narratives.risk` | `RiskAssessmentSchema` (`narrative.ts`) | below |
| `reports.sections` | `ReportSectionSchema.array()` (`report.ts`) | ENGINE §17.3 |
| `reports.predictions` | `PredictionSchema.array()` | ENGINE §17.4 |
| `reports.verdict` / `reports.bottom_line` | `VerdictSchema` / `BottomLineSchema` | ENGINE §17.5 / §17.2 |
| `reports.evidence_pack` | `EvidencePackSchema` (`evidence.ts`) | ENGINE §17.1 |
| `reports.audit` | `ReportAuditSchema` | ENGINE §17.8 |
| `interviews.panel` | `PanelDefinitionSchema` (`interview.ts`) | ENGINE §18.2 |
| `interviews.transcript` | `ChatTurnSchema.array()` | below |
| `interviews.answers` | `PanelAnswerRecordSchema.array()` | ENGINE §18.3 |
| `interviews.results` | `PanelResultsSchema` | ENGINE §18.3–18.6 |
| `job_events.data` | `z.record(z.string(), z.unknown())` (≤ 4 KB serialised) | API §6.2 |

```ts
// common.ts
type ErrorInfo = { code: string; message: string; step?: string; attempt?: number; at: string };
type JobProgress = { phase: string; done: number; total: number; message?: string; updatedAt: string };

// scenario.ts: ScenarioSettingsSchema = ScenarioSettingsBaseSchema (plain object with the defaults below) + the source rule.
// Request bodies (API R1, R4) use ScenarioSettingsPatchSchema: the same field schemas, all optional, no defaults.
type ScenarioSettings = {
  populationSize: number;                       // 20..300, default 80
  segmentSource: "seeds" | "library" | "user";  // default "seeds"; "library" requires libraryShares, "user" requires userSegments
  libraryShares?: Partial<Record<LibrarySegmentId, number>>; // percent per used segment: 4..8 entries of 2..60, sum 100 (ENGINE §3.4)
  userSegments?: { name: string; share: number; description: string }[]; // 4..8 rows; share a whole percent 2..60; shares sum 100
  defaultReportTemplate: ReportTemplate;        // from the scenario template (ENGINE §3.3)
  defaultPreset: "quick" | "standard" | "thorough";  // default "standard" (ENGINE §6.2)
};

// knowledge.ts
type SourceRef = { seedDocumentId: string; chunkIndex: number; quote: string }; // quote ≤ 300 chars
type KnowledgeStats = { documents: number; chunks: number; entities: number; relations: number; facts: number;
  truncatedEntities: number; mergedByRule: number; mergedByModel: number; extractedAt: string; costUsd: number };

// world.ts
type WorldStats = {
  agents: number; actors: number; bySegment: Record<string, number>;
  activityTiers: Record<ActivityTier, number>; influenceTiers: Record<InfluenceTier, number>;
  ageSpan: [number, number]; regions: number; skepticShare: number;
  baselineSentiment: { mean: number; sd: number }; baselineIntent: { mean: number; sd: number };
  graph: { edges: number; meanOutDegree: number; medianOutDegree: number; maxInDegree: number;
           inDegreeGini: number; repairedIsolates: number };
  communityMembers: Record<string, number>; seedPosts: number;
  promptTokens: { min: number; median: number; max: number };
};

// agent.ts
type AgentAttributes = {
  segmentId: string | null; isSkeptic: boolean;
  age: number; region: string; incomeBand: string;
  experience: "newcomer" | "intermediate" | "experienced" | "expert";
  platforms: { feed: number; forum: number };          // usage weights 0..1; a platform is used iff weight ≥ 0.15
  ocean: { o: number; c: number; e: number; a: number; n: number }; // 0..1
  stubbornness: number;                                  // λ, 0.1..0.9
  priceSensitivity: 1 | 2 | 3 | 4 | 5;
  brandAffinity: Record<string, number>;                 // brand key → −1..1 ("subject", competitor keys)
  communities: string[];                                 // community slugs, 1..3
  interestTags: string[];                                // lowercase slugs, 3..8 (from segment + persona)
  outDegreeTarget: number;                               // social-graph sampler input
};
type PersonaProfile = {
  bio: string;                                           // 40..90 words
  voice: { tone: string; verbosity: "terse" | "medium" | "chatty"; emoji: "none" | "rare" | "frequent"; slang: string[] };
  interests: string[]; changeMyMind: string; stanceText: string;
};
type AgentBaseline = { awareness: number; sentiment: number; intent: number; confidence: number; stanceText: string };

// run.ts
type ScheduleSpec =
  | { kind: "preset"; preset: "launch-week" | "launch-week-extended" | "uniform-12h"; rounds?: number } // rounds 1..30 (ENGINE §6)
  | { kind: "custom"; hours: number[] };                                       // 1..30 entries, each 1..48
type Variant = { label: string; description: string; variables: WorldVars };
type RunConfig = {
  schedule: ScheduleSpec; replicas: number;              // 1..7
  maxActivePerRound: number;                             // 5..120, default 40
  models: { agent: string; analyst: string; writer: string };
  preset: "quick" | "standard" | "thorough" | "custom"; // run preset that produced replicas + schedule (ENGINE §6.2)
  maxCostUsd: number;                                    // per replica, 0.01..MAX_REPLICA_COST_USD (default 2.00)
  maxGroupCostUsd: number;                               // whole group, ≤ MAX_RUN_GROUP_COST_USD (default 10.00)
  narrativeEvery: number;                                // default 4
  promptVersions?: Record<string, string>;               // written by init: { agentTurn, memorySummary, narratives }
};

// cost.ts
type CostEstimate = { agentCalls: number; analystCalls: number; writerCalls: number;
  inputTokens: number; cachedInputTokens: number; outputTokens: number;
  usd: { perReplica: number; group: number; report: number }; wallClockMinutes: number;
  priceTableVersion: string; computedAt: string };

// metrics.ts
type Band = { median: number | null; p10: number | null; p90: number | null; n: number };
type GroupAggregate = {
  replicasUsed: number; replicaIds: string[];
  byRound: { round: number; simDay: number; n: number; metrics: Record<ScalarMetricKey, Band> }[];
  bySegment: Record<string, { round: number; n: number; metrics: Record<SegmentMetricKey, Band> }[]>;
  final: Record<ScalarMetricKey, Band>;                  // last round reached by every used replica
  computedAt: string;
};

// narrative.ts
type RiskAssessment = {
  probability: "low" | "medium" | "high"; probabilityValue: number;      // 0..1
  impact: "low" | "medium" | "high" | "severe";
  proximity: "immediate" | "near" | "later"; proximityDays: number;      // simulated days until material
  recoverability: "easy" | "moderate" | "hard";
  leadingIndicator: string; mitigation: string;
};

// interview.ts
type ChatTurn = { id: string; role: "user" | "agent"; text: string; at: string; llmCallId?: string; error?: boolean }; // error: an agent turn whose stream failed (API R26)
```

---

## 6. Hot-query indexes
| Query (who runs it) | Shape | Index |
|---|---|---|
| Live feed / post browser (UI poll, `GET /api/runs/:id/posts`) | `run_id = ? [and round = ?] [and platform = ?] [and author_segment_id = ?] order by seq desc limit 50` | `posts_run_round_platform_idx`, `posts_run_segment_idx`, `posts_run_seq_idx (run_id, seq desc)` |
| Feed candidates (engine, every round) | posts of a run with `round between r−k and r` (48 h window); the seed-post copies of the run are its round-0 rows (§4.13) | `posts_run_round_platform_idx` |
| Seed templates (run `init` materialisation, world preview) | `world_id = ? and run_id is null` | `posts_seed_idx` |
| Extraction staging (engine `merge-entities`) | `scenario_id = ? order by seed_document_id, chunk_index` | PK `kg_chunk_extractions` |
| Engagement recount (engine settle, one statement per 500 posts) | the posts of one run: likes by `post_id`, replies by `parent_post_id`, reposts and quotes by `quoted_post_id`, exposure rows of the run | `reactions_post_idx`, `posts_parent_idx`, `posts_quoted_idx`, PK `exposures` (run prefix) |
| Thread view and cascades | `root_post_id = ?`, `parent_post_id = ?`, `quoted_post_id = ?` | `posts_root_idx`, `posts_parent_idx`, `posts_quoted_idx` |
| Exposure write/read (engine settle) | `(run_id, round, agent_id)` upsert | PK `exposures` |
| Agent memory (last 6 exposures) | `run_id = ? and agent_id = ? order by round desc limit 6` | `exposures_agent_idx` |
| Agent state history (interviews, resume) | `run_id = ? and agent_id = ? [and round = ?]` | PK `agent_states` |
| Round metrics (settle) | all agent states of `(run_id, round)` | `agent_states_round_idx` |
| Cost so far / audit (engine, UI) | `sum(cost_usd) where run_id = ?` | `llm_calls_run_idx` |
| Spend of one owner (engine: scenario, world, report and interview totals) | `sum(cost_usd) where ref_type = ? and ref_id = ? [and step_id like '<prefix>%']` | `llm_calls_ref_idx` |
| Live log (UI poll) | `ref_type = ? and ref_id = ? and seq > ? order by seq` | `job_events_ref_idx` |
| Run log drawer | `run_id = ? and seq > ?` | `job_events_run_idx` |
| Concurrent-run cap (API, `startRunGroup`) | `count(*) where status in ('queued','running')` | `runs_active_idx` |
| Follow graph (engine) | followers / followees of an agent within a world | `follows_follower_idx`, `follows_followee_idx` |
| Dashboard | scenarios `order by updated_at desc` | `scenarios_updated_idx` |
| Health report (API §4.2) | latest real-provider `llm_calls` by `created_at` (`provider <> 'mock'`) | `llm_calls_real_created_idx` |
| Spend summaries (API §4.2) | `llm_calls` by `created_at` | `llm_calls_created_idx` |

Every engine query is bounded by `run_id` (or `world_id`) and a round range; there are no unbounded scans. Descending keys are declared `desc nulls first`, the ordering of `ORDER BY … DESC`, so these indexes serve it (§10).

---

## 7. Size expectations

Rows for **one run group at the maximum envelope** (N = 300 population + up to 15 named actors, 30 rounds, 7 replicas, `maxActivePerRound` = 120) and, in brackets, for the **default** group (80 agents, 16 rounds, 3 replicas, 40 max active). Bytes are heap estimates before indexes (add ≈ 50% for indexes).

| Table | Rows at max [default] | Basis | Approx. size at max |
|---|---|---|---|
| agents | 315 [84] | N + actors | 1.8 MB (system prompt ≈ 3.5 KB each) |
| agent_follows | ≈ 7,000 initial + ≈ 400 simulated per run [≈ 1,000] | mean out-degree ≈ 22 at N = 300 (ENGINE §5) | 1 MB |
| communities | 3–6 | spec | < 10 KB |
| run_groups / runs | 1 / 7 [1 / 3] | | < 50 KB |
| run_events | ≤ 24 (`MAX_EVENTS`) | | < 50 KB |
| posts | ≈ 27,500 [≈ 1,100] + 75 seed templates + 75 seed copies per run | ≈ 130 posts per round per run at 120 active | 16 MB |
| reactions | ≈ 25,000 [≈ 900] | ≈ 1 like per active turn | 2.5 MB |
| exposures | 66,150 [≈ 4,000] | agents × rounds × replicas | 28 MB (uuid arrays) |
| agent_states | 68,355 [≈ 4,300] | agents × (rounds + 1) × replicas | 19 MB |
| run_rounds | 210 [48] | rounds × replicas, metrics ≈ 6 KB each | 1.3 MB |
| narratives | ≈ 450 [≈ 100] | 8 cadences × ≤ 8 rows × replicas | 0.3 MB |
| llm_calls | ≈ 30,000 [≈ 1,600] | turns + memory refreshes + narratives + report | 6 MB |
| job_events | ≈ 7,000 [≈ 700] | ≈ 3 events per step | 2 MB |
| reports | 1–3 | evidence pack 100–400 KB + sections | 1.5 MB |
| interviews | 1 panel × 300 agents × 12 questions | answers JSONB | 1.5 MB |
| **Total** | | | **≈ 80 MB heap, ≈ 120 MB with indexes [≈ 4 MB default]** |

Implications: the Supabase free tier (500 MB) holds ≈ 4 maximum groups or ≈ 120 default groups; Pro (8 GB) is comfortable. Knowledge tables are small (≤ 2,000 entities, ≤ 300,000 seed characters per scenario ≈ 1 MB). PGlite in `./.data/pglite` handles the default envelope easily; integration tests use in-memory PGlite and the 12 × 3 × 2 mock pipeline (< 1 MB).

---

## 8. State machines

Transitions are performed only by the code paths named in each table. "Command" = server-side function in `features/<area>/commands.ts` shared by route handlers and server actions (API §7). "Job" = step function in `lib/jobs/functions/*.ts` (same code under both job drivers). Every transition writes a `job_events` row (`code = "<aggregate>.status"`, `data = { from, to }`).

### 8.1 Scenario

```mermaid
stateDiagram-v2
  [*] --> draft: createScenario
  draft --> ingesting: startExtraction
  ingesting --> ready: extractKnowledge.finalize
  ingesting --> failed: extractKnowledge.onFailure
  failed --> ingesting: startExtraction (retry)
  ready --> ingesting: startExtraction (re-extract)
```

| From → to | Code path | Guard |
|---|---|---|
| — → draft | `createScenario` (`POST /api/scenarios`, wizard step 1) | valid question + template |
| draft/ready/failed → ingesting | `startExtraction` (`POST /api/scenarios/:id/extract`, wizard finish, Re-extract) | not already `ingesting`; zero seeds is allowed (empty graph, the spec is built from the question alone) **(spec decision)** |
| ingesting → ready | job `extractKnowledge`, step `finalize` | after `merge-entities` replaced entities/relations/facts in one transaction: writes `knowledge_stats`, clears `knowledge_stale`, marks the seeds extracted and deletes the staging rows (§4.3a), in one transaction |
| ingesting → failed | job `extractKnowledge` `onFailure` (after retries) | stores `error` |

`knowledge_stale` is set by `addSeed` / `deleteSeed` when status is `ready`. `question` and `template` become read-only once a world exists (enforced in `updateScenario`).

### 8.2 World

```mermaid
stateDiagram-v2
  [*] --> queued: createWorld
  queued --> building: buildWorld.population-spec
  building --> ready: buildWorld.finalize
  building --> failed: buildWorld.onFailure
  failed --> queued: rebuildWorld
  ready --> queued: rebuildWorld / updateWorldSpec (no run groups)
```

| From → to | Code path | Guard |
|---|---|---|
| — → queued | `createWorld` (`POST /api/scenarios/:id/worlds`) | scenario `ready` |
| queued → building | first step of job `buildWorld` | |
| building → ready / failed | `buildWorld` `finalize` / `onFailure` | |
| ready/failed → queued | `rebuildWorld` (`POST /api/worlds/:id/rebuild`), `updateWorldSpec` (`PATCH /api/worlds/:id/spec`) | world has **no** run groups; otherwise the edit creates a new world version (`spec_source = edited`, `parent_world_id` set, `version + 1`, same seed unless changed) and this world and its runs are untouched |

A rebuild deletes the world's agents, follows, communities and seed post templates inside the `population-spec` (or `agents-batch-00`, when the spec is reused) step before writing new ones. `worlds.clearPopulation` performs that delete under a row lock on the world and refuses with `CONFLICT` (`reason: world_has_run_groups`) when the world has run groups.

### 8.3 Run group, run and round

```mermaid
stateDiagram-v2
  [*] --> queued: createRunGroup
  queued --> running: runSimulation.init
  running --> completed: finalize (last round)
  running --> completed_partial: cost cap / step budget
  running --> failed: onFailure
  running --> cancelled: cancelRunGroup (optimistic cancel)
  queued --> cancelled: cancelRunGroup
  failed --> queued: resumeRunGroup
  cancelled --> queued: resumeRunGroup
```

The diagram is the **run** (replica) machine. The **run group** status is never set directly; `recomputeGroupStatus(groupId)` derives it inside the same transaction that changes any run (called from `init`, `finalize`, `onFailure`, the cancel path and `resumeRunGroup`). The repository runs it in a transaction of its own (a savepoint inside the caller transaction), so the row lock, the status write and the `run_group.status` event stay atomic even on a bare handle:

| Condition over the group's runs (first match wins) | Group status | `partial_reason` |
|---|---|---|
| every run `queued` | `queued` | — |
| any run `queued` or `running` | `running` | — |
| every run `completed` | `completed` | — |
| ≥ 1 run `completed` or `completed_partial` | `completed_partial` | the runs' common reason if all non-completed runs are `completed_partial` with one reason, else `replicas_incomplete` |
| ≥ 1 run `failed` | `failed` | — |
| otherwise (all `cancelled`) | `cancelled` | — |

The transaction that moves the group to a terminal status (`completed`, `completed_partial`, `failed`, `cancelled`) locks the group row (`select … for update`), recomputes `aggregate`, and — if `auto_report` and the status is `completed` or `completed_partial` — inserts a `reports` row and emits `report/generate.requested` (exactly once: the emit happens only when the update actually changed the status); no auto-report is inserted when the group already has a report in `queued`, `generating` or `ready`, so cancel → resume → complete never queues a second one).

| Run transition | Code path |
|---|---|
| — → queued | `createRunGroup` inserts R runs |
| queued → running | `runSimulation` step `init` |
| running → completed | step `finalize` after the last round settles |
| queued → queued (dispatched) | `dispatchQueuedRuns` (API §6.4) sets `dispatched_at` and emits `run/replica.requested`; called by `startRunGroup`, every terminal run transition and `resumeRunGroup` |
| running → completed_partial | step boundary check: projected replica cost > `config.maxCostUsd` (`cost_cap`), projected group cost > `config.maxGroupCostUsd` (`group_cost_cap`), or the step budget guard (`step_budget`, ENGINE §16.5) |
| running → failed | Inngest `onFailure` handler / inline driver catch, after 3 retries |
| running/queued → cancelled | `cancelRunGroup` (optimistic cancel) sets `cancel_requested` and immediately marks every unfinished (queued or running) run `cancelled`, then recomputes the group status; steps also check the flag at each boundary and Inngest `cancelOn` stops scheduling further steps; a step already in flight finishes harmlessly (`runs.mergeProgress` ignores a merge once the run is terminal, that is `completed`, `completed_partial`, `failed` or `cancelled`; `queued` and `running` runs accept it) |
| failed/cancelled → queued | `resumeRunGroup` (`POST /api/run-groups/:id/resume`): clears `cancel_requested` and `error`, keeps `current_round`, re-emits `run/replica.requested` |

Round machine (`run_rounds.status`): `pending` (row inserted by `init` for every round) → `running` (step `round-{r}-events`) → `settled` (step `round-{r}-settle`). Resume restarts at round `current_round + 1`; partially processed rounds are recomputed from their start because every write in a round is an upsert keyed by `(run, round, …)`. `round-{r}-events` begins with `runRounds.reset(runId, r)` (D11), which deletes the round's posts, reactions, exposures, follows, states and narratives and returns its `run_rounds` row to `pending` with counters, metrics and timestamps cleared — the only backwards move of the machine, needed when a replica stopped after `round-{r}-settle` but before `round-{r}-narratives` (round settled, `current_round` still r − 1). Each `round-{r}-batch-{b}` writes inside one transaction that first calls `runRounds.clearTurns(runId, r, agentIds)` (deletes the batch members' round-r posts — never event posts — likes and follows), so a retried batch replaces its actions rather than adding to them.

### 8.4 Report

```mermaid
stateDiagram-v2
  [*] --> queued: createReport / auto-report
  queued --> generating: generateReport.evidence-pack
  generating --> ready: assemble (all sections ok)
  generating --> partial: assemble (some sections failed)
  generating --> failed: onFailure (pack or summary failed)
  partial --> generating: retryReport (sections)
  failed --> queued: retryReport (whole report)
```

Code paths: `createReport` (`POST /api/reports`), the auto-report branch in §8.3, job `generateReport`, `retryReport` (`POST /api/reports/:id/retry`). Section-level status lives inside `sections[]` (`pending → writing → ok | failed`).

### 8.5 Interview

```mermaid
stateDiagram-v2
  [*] --> active: chat — first message (POST /api/interviews)
  active --> active: next message
  [*] --> queued: panel — createPanel
  queued --> running: runPanel.batch-00
  running --> completed: runPanel.aggregate
  running --> failed: onFailure
  failed --> queued: retryPanel
```

A chat never terminates (it can be reopened at any time; a failed turn is stored as an agent turn with an error marker and the chat stays `active`). Panel code paths: `createPanel` (`POST /api/interviews/panel`), job `runPanel`, `retryPanel` (`POST /api/interviews/:id/retry`).

---

## 9. Determinism and provenance
| Artifact | Seed | Model | Prompt version | Other provenance |
|---|---|---|---|---|
| entities / relations / facts | input-determined (chunk text; extraction runs at temperature 0) | `entities.model` | `entities.prompt_version` | `source_refs`, `facts.quote` |
| world (spec, graph, seed posts) | `worlds.seed` | `worlds.model_ids` | `worlds.prompt_versions` | `parent_world_id`, `spec_source` |
| agent | `agents.seed` (derived from world seed + index) | `agents.model` | `agents.prompt_version` | `system_prompt_hash` |
| run (posts, reactions, exposures, states, metrics) | `runs.seed` = `base_seed + replica_index` | `runs.config.models` | `runs.config.promptVersions` (written at `init`) | `runs.digest`, `llm_calls` |
| narratives | `narratives.seed` | `narratives.model` | `narratives.prompt_version` | validated `representative_post_ids` |
| report | `reports.seed` | `reports.model_ids` | `reports.prompt_version` | `evidence_hash`, `audit` |
| interview | `interviews.seed` | `interviews.model_ids` | `interviews.prompt_version` | per-answer mapping stored |

Rules that make mock mode byte-identical (ENGINE §1 has the algorithms):
1. All randomness comes from the seeded PRNG streams (ENGINE §1.2); no `Math.random()`, `Date.now()` or `crypto.randomUUID()` inside `lib/engine/**` except for ids.
2. Ids (UUID v7) and wall-clock timestamps are **excluded** from equality; content refers to agents by `index`, posts by `seq`, events by `ordinal`.
3. Engine floats are stored as `double precision` (round-trips exactly through postgres.js and PGlite), and every round's step re-reads its inputs from the database, so inline, Inngest and resumed executions see identical inputs. **(spec decision: no `real` columns for engine state)**
4. Rows are always processed in a total order (agent `index`, post `seq`, event `ordinal`); parallel model calls are applied in agent-index order, never completion order.
5. `runs.digest` = SHA-256 of the canonical export (`canonicalRunExport(runId)`: posts, reactions, exposures, agent states and round metrics with ids replaced as in rule 2, keys sorted, integers exact and fractional numbers formatted with 9 significant digits; a non-finite number or a value JSON cannot represent exactly, such as a `Date` or `Map`, is refused as a bug). Integration tests compare digests (ENGINE §21).

---

## 10. Drizzle conventions
| Item | Convention |
|---|---|
| Versions | `drizzle-orm` 0.45.x and `drizzle-kit` 0.31.x (stable line; never mix with 1.0 RC packages) |
| Schema files | One file per aggregate in `lib/db/schema/`: `enums.ts`, `scenarios.ts`, `seeds.ts`, `knowledge.ts` (entities, relations, facts), `staging.ts` (kg_chunk_extractions), `worlds.ts`, `agents.ts` (agents, agent_follows, communities), `runs.ts` (run_groups, runs, run_events, agent_states, run_rounds, narratives), `posts.ts` (posts, reactions, exposures), `reports.ts`, `interviews.ts`, `telemetry.ts` (llm_calls, job_events), `app-meta.ts` (app_meta), `columns.ts` (shared builders: `id`, `timestampMs`, `createdAt`, `updatedAt`, `usd`, `costCheck`, array columns), `index.ts` (re-exports). No Drizzle `relations()` are declared; repositories write explicit joins |
| Indexes | Descending keys are `.desc().nullsFirst()`: bare `.desc()` emits `DESC NULLS LAST`, which an `ORDER BY … DESC` (nulls first) cannot use **(T1.1 review)** |
| Casing | `casing: "snake_case"` in both `drizzle()` and `drizzle.config.ts`; TS property names camelCase |
| `drizzle.config.ts` | `defineConfig({ dialect: "postgresql", schema: "./lib/db/schema/index.ts", out: "./lib/db/migrations", casing: "snake_case", strict: true, verbose: true, dbCredentials: { url: process.env.DIRECT_URL ?? process.env.DATABASE_URL } })` |
| Generating | `pnpm db:generate --name <snake_case_change>` → `drizzle-kit generate --name …` → `lib/db/migrations/NNNN_<name>.sql` plus `meta/_journal.json` and `meta/NNNN_snapshot.json` (0.31 layout, index prefix). One migration per change set; review the SQL; never edit an applied migration; enum additions go in their own migration; `drizzle-kit push` is not used outside throwaway prototypes |
| Applying (Postgres) | `pnpm db:migrate` → `tsx scripts/db-migrate.ts`: opens a dedicated `postgres(DIRECT_URL, { max: 1 })` connection (session-capable, port 5432) and runs `migrate(db, { migrationsFolder: "lib/db/migrations" })` from `drizzle-orm/postgres-js/migrator`. Vercel `buildCommand`: `pnpm db:migrate && pnpm build` |
| Applying (PGlite) | Same folder through `drizzle-orm/pglite/migrator`. `lib/db/client.ts` runs it automatically on first use when `DATABASE_DRIVER=pglite` (fresh clone works with `pnpm dev`) **(spec decision)** |
| Runtime client | `lib/db/client.ts` → `getDb()` singleton per process. Postgres: `postgres(DATABASE_URL, { prepare: false, max: DB_POOL_MAX (default 3), ssl: "require" unless host is localhost, idle_timeout: 20, connect_timeout: 10 })`; PGlite: `new PGlite(PGLITE_DATA_DIR ?? "./.data/pglite")`. Both wrapped with `drizzle({ client, schema, casing: "snake_case" })` and exported as type `Db` (repositories accept `Db \| Tx`) |
| Pooler rules | Transaction pooler (:6543): no prepared statements, no `LISTEN/NOTIFY`, no session `SET`, no advisory locks, short transactions (< 1 s); row locks via `select … for update` inside a transaction are fine |
| Repositories | `lib/db/repositories/<aggregate>.ts`; plain functions `(db, input) => result` returning parsed domain types (JSONB parsed with the §5 schemas); no business rules |

### 10.1 `lib/db/test-db.ts` contract

```ts
export type TestDb = {
  db: Db;                               // drizzle over in-memory PGlite, schema + casing as production
  client: PGlite;
  reset(): Promise<void>;               // TRUNCATE every table RESTART IDENTITY CASCADE (keeps migrations)
  close(): Promise<void>;
};
export async function createTestDb(): Promise<TestDb>;          // new PGlite() + migrate(lib/db/migrations)
export async function withTestDb<T>(fn: (t: TestDb) => Promise<T>): Promise<T>; // create → fn → close
```

Rules: one database per test file (`beforeAll(createTestDb)`, `afterEach(reset)`, `afterAll(close)`); tests never share state across files; the committed migrations (not `pushSchema`) are applied so tests exercise production SQL; a migration test asserts that every table in §4 exists and that `drizzle-kit check` reports no drift. Pooler-specific behaviour is covered only by the optional nightly smoke test against Supabase.

---

## 11. Retention and deletion

- **No soft delete.** Seeds are confidential and must be truly removable (FR-SCN-08, NFR-16); every artifact is immutable once complete, so reproducibility never depends on tombstones; and a `deleted_at` filter on every query plus cascade emulation would add risk for a small internal team that already confirms destructive actions.
- **Delete scenario** (`DELETE /api/scenarios/:id`): a single `delete from scenarios where id = $1`. Postgres cascades remove, in dependency order: `seed_documents`, `kg_chunk_extractions`, `entities`, `relations`, `facts`, `worlds` → (`agents`, `communities`, `agent_follows`, seed post templates), `run_groups` → (`run_events`, `runs` → (`posts` including the seed-post copies, `reactions`, `exposures`, `agent_states`, `run_rounds`, `narratives`, simulated `agent_follows`, `interviews`, `llm_calls`)), `reports`, `interviews`, `llm_calls`, `job_events`. Nothing referencing the scenario remains. The command refuses with `CONFLICT` while any run is `queued`/`running`, a world is `building`, a report is `generating` or a panel is `running` (cancel first). **(spec decision)**
- **Delete seed** (`DELETE /api/seeds/:id`): removes the row and its staged extractions (`kg_chunk_extractions`, cascade); `facts.seed_document_id` becomes null; entity `source_refs` keep the dangling id (UI shows "source deleted"); `knowledge_stale = true` if the scenario was `ready`.
- Worlds, run groups, reports and interviews are not individually deletable in the MVP (they disappear with their scenario). **(spec decision)**
- No automatic expiry. Inngest's own run history (24 h on the free plan, 7 days on Pro) is not part of our data; resume relies only on our tables.
