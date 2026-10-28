# Cross-lane addendum (binding on all phase plans)

> **For Claude:** Implementers of the tasks named below MUST apply these resolutions even when their phase plan says otherwise. Each item names the owning lane/task. Reviewers check this file too. Update `docs/API.md`, `docs/ENGINE.md`, `docs/DATA_MODEL.md` in the same commit when an item changes a contract (docs-first rule).

Source: gaps G1–G14 raised by the Phase 4 (UI) plan against the Phase 3 (API) and Phase 2 (engine) plans, resolved by the coordinator on 2026-10-18.

| # | Gap | Resolution | Owner |
|---|-----|------------|-------|
| G1 | No spend summary for the masthead cost badge | Add `getSpendSummary()` to `features/settings/queries.ts` returning `{ todayUsd, monthUsd, totalUsd }` from `llm_calls`; expose via `GET /api/health?include=spend` (data.spend) | Lane B, T3.3 |
| G2 | Report GET (R23) lacks cited-post details for quote links | R23 response gains `citedPosts: PostDto[]` (every post id referenced by any section's `evidence`), each with `runId`, `replicaIndex`, `round` | Lane B, T3.3 |
| G3 | Short ids: ENGINE §17.6 uses the first 4 hex chars, identical across UUID v7 | Short id = **last 4 hex characters** of the UUID, everywhere (engine Markdown export, API, UI) | Lane A (ENGINE §17.6 doc fix + export), Lane C |
| G4 | No panel cost estimate before starting | `POST /api/interviews/panel` accepts `{ dryRun: true }` and returns `{ estimate: { calls, usd } }` without creating anything | Lane B, T3.3; estimate math from Lane A `estimatePanelCost()` |
| G5 | Compliance items are `{ text, open }`; verdict conditions have no due dates | Accepted as-is for MVP; UI tags gating conditions; no due dates | — |
| G6 | Scenario create (R1) and world build (R4) accept no seed | R1 accepts optional `seed` (integer, becomes `scenarios.seed`); R4 accepts optional `seed` override for the world build | Lane B, T3.2/T3.3 |
| G7 | ChartSpec names differ between UI §7.5 and ENGINE §17.9 | ENGINE §17.9 names are canonical; UI doc §7.5 to be updated by docs-keeper | Lane C follows ENGINE; Lane D doc fix |
| G8 | Estimate (R15) requires `worldId`; wizard needs an estimate before a world exists | R15 also accepts `{ agents, replicas, schedule }` without `worldId` and returns the same estimate shape (pure math) | Lane B, T3.3 |
| G9 | Scenario list lacks dashboard stats | R2 list items gain `runGroupCount`, `lastRunAt`, `worldStatus`, `totalCostUsd` | Lane B, T3.2 |
| G10 | Knowledge graph does not mark the subject entity | Graph endpoint entity DTO gains `isSubject: boolean` (matches population spec subject name/aliases; false until a world exists) | Lane B, T3.2 |
| G11 | No per-replica final agent state | New `GET /api/runs/:id/agent-states?round=final|<n>` returning `{ agentId, segmentId, awareness, sentiment, intent, stanceText }[]` (paginated, cursor) | Lane B, T3.3 |
| G12 | `PostDto` has no title | `posts.title` (text, nullable; forum thread roots only, ≤ 120 chars). Agent turn forum `post` action gains optional `title`; mock provider generates one; `PostDto.title` | Lane B (DB, T1.1), Lane A (ENGINE agent turn, T2.6), Lane B (DTO) |
| G13 | Example actions deferred by Phase 3 (H7) | Lane B implements `loadExample(id)`, `tryExample(id)` (creates scenario + seeds + builds world + starts a `quick` run group in one server action) and `resetExamples()` in `features/scenarios/actions.ts` during T3.2 | Lane B, T3.2 |
| G14 | R23 returns only `evidencePack.series`, not the chart tables API.md promises | R23 returns every table a ChartSpec may reference: `series`, `lifts`, `hist:*`, `sov:*`, `psm:*`, `gg:*`, so a report renders with no further requests (API.md R23 is authoritative) | Lane B, T3.3 (with Lane A `buildChartTables()` in the report engine) |

## Additional coordination rules
- `lib/config/limits.ts` exposes a typed `ENV_TUNABLES` table (no plain `MAX_SEEDS`-style constants); read runtime limits from `getEnv()` (e.g. `env.MAX_SEEDS`). Phase 3 Task 2 must adapt.
- `lib/utils/errors.ts` (T1.0) is the single error module: `AppError { code, status, retryable, message, details?, cause? }` with the eight subclasses; Phase 3 Task 3 only adds `ForbiddenOriginError`, `JobEnqueueError`, `assertWithinLimit`.
- `lib/utils/logger.ts` (T1.0) exports `createLogger(scope)` and `logger`; redaction covers `/key|secret|token|password|authorization|cookie/i` plus exact `prompt`/`completion`, nested.
- `lib/engine/schemas/dto.ts` is created by Lane B (Phase 3) and reviewed by Lane A.
- Engine facade must export `prepareSeed()`, `estimatePanelCost()`, `buildChartTables()`; `DefaultRunEvent` has `authorRole`.

## Rulings added after the Phase 1 plan (2026-10-18, evening)
- **Phase 1 hand-off is authoritative for interfaces.** `docs/plans/2026-10-18-phase-1-foundations.md` (hand-off section + Appendix A, PD-1..PD-27) defines the repository registry keys and method names, `lib/utils/rng.ts`, `lib/utils/ids.ts`, `lib/ai/mock/contexts.ts` shapes, `JOB_LIMITS`/`INGEST_LIMITS` tables, `DefaultRunEvent` (`authorKind`, `authorRole`, `actorRole?`, `setsVariables`), and the two-layer schema exports. Phase 2 and Phase 3 implementers align to it.
- **Phase 3 must not re-add methods Phase 1 already provides**: `llmCalls.lastOutcomes`, `jobEvents.appendStatus`, `runs.countActive`, `runRounds.listRange`, `jobEvents.listByRun` (Phase 3 Tasks 8, 16, 20, 23 skip those appends).
- **No `LlmError` class.** AI failures throw `UpstreamAiError` with reasons `output_invalid` (502), `provider_error` (502), `provider_unavailable` (503). Docs-keeper fixes ENGINE §0.2 and CONVENTIONS §5 wording.
- **Execution order for Phase 1**: T1.2 → T1.1 on `main` (sequential), then Lane A (T1.6 → T1.3) in parallel with Lane B (T1.4 → T1.5) in separate worktrees, then T1.7 (coverage gate) on `main`.
- **Commits by implementers**: `git commit -m "…" -- <explicit paths>` (pathspec commit) so concurrent staging can never leak another agent's files.

## Lane A hand-off notes for Phase 2 (AI layer as implemented, branch worktree-agent-a3a6257363fb694fc)
1. Use `createAiClient` once per step/request; calling `structuredCall` directly creates a new limiter and mock cache per call (no cross-call concurrency limit, spurious cache writes).
2. Callers supply per-purpose settings: `PURPOSE_SETTINGS[p].maxOutputTokens` and `temperatureFor(env, p)`; there are no defaults.
3. Costs come from the `onCall` ledger sink, not `result.calls` (failed attempts still cost tokens). `structuredCall` never updates run/world costs: the engine calls `runs.addCost` / `worlds.addCost` and enforces caps with `meanCost`, `projectBatchCost`, `wouldExceedCap`.
4. Ledger rows: written after the final outcome; every attempt carries the final status plus its own `errorCode`; HTTP retries (429/529/5xx/timeouts) are not separate rows; `attempt` is 1 (original) or 2 (repair); `latencyMs` includes limiter queueing and backoff; a throwing sink rejects the call.
5. Mock contexts are not validated: a wrong-shaped context throws a raw `TypeError` (no ledger row, no fallback). Mock repair regenerates identical output, so a schema failure in mock mode ends in fallback or `UpstreamAiError` — fix the generator, not the prompt.
6. Determinism: `mockSeedKey(seed, purpose, round, index)` with a distinct index per agent/batch; never put ids in keys; `panel_answer` and `panel_map` share one `valueSeedKey`; `questionIds` must include Gabor-Granger rung ids (`gg@<price>`).
7. T2.6 (G12 forum title): when `title` joins `AgentTurnLLMSchema`, add `title: null` to the mock's blank action and generate titles for forum posts, or `mock.test.ts` fails.
8. Aborting `args.signal` surfaces as a non-retryable `provider_error` (502): check `signal.aborted` first and treat it as cancellation. Timeouts are retryable.
9. AI SDK 7.0.143: output is parsed inside `generateText`; a non-stop finish with empty text raises `NoOutputGeneratedError`, recorded as `schema_invalid` and repaired.
10. `structuredOutputMode: "outputFormat"` is unverified against the live API for the 5.5 models; the live smoke test checks it; `"jsonTool"` is the fallback.
11. `@/lib/utils` and `@/lib/ai` are module groups, not barrels: import `@/lib/utils/rng`, `@/lib/ai/structured`, `@/lib/ai/mock`, etc.
12. Known follow-ups for T1.7: `rng.ts` `weighted`/`bernoulli` untested; `exampleByKey`, `mockRng`, `LLM_ERROR_CODES` unexercised; plain `Error` guards in `lib/ai`/`lib/utils` → `InternalError` (except `lib/templates`, which may not import errors); `segment()` in the mock world generator takes 5 params; ENGINE §0.2 and CONVENTIONS §5 still say `LlmError`.

## Lane B hand-off notes (jobs + ingest as implemented, branch worktree-agent-ac1d75e1a296f6094)
Rulings (applied in Lane B's follow-up commit): exactly one `error` job event per failed job, written by the driver layer in both drivers (`JobDefinition.onFailure` never writes it); event payloads follow API.md §5.2 (`step.retry` → `{ attempt, error }`, `error` → `{ step, attempt, message }`); invalid Inngest payloads throw `NonRetriableError`; inline driver never leaks unhandled rejections.
For Phase 2 (T2.11 JobDefinitions):
- `createEngine()` runs on every Inngest re-entry: keep it cheap (reuse cached db/env) and never throw from it.
- Import cycle: `lib/jobs/driver.ts` re-exports `getJobDriver` from `runtime.ts`, which imports `functions/index.ts`; definition modules call `getJobDriver()` inside steps, never at module top level.
- Dispatcher: call `dispatchQueuedRuns(driver, { db?, maxConcurrentRuns? })` AFTER the transaction that transitions a replica and recomputes group status; `recomputeGroupStatus` must run inside `repos.transaction`.
- Hand-off signatures are authoritative over API.md prose: `assertNotCancelled(db, runId)`, `dispatchQueuedRuns(driver, { db?, maxConcurrentRuns? })`.
For Phase 3 (routes):
- No barrels: import `@/lib/ingest/upload` (`validateUpload`), `@/lib/ingest/parse` (`parseDocument`), `@/lib/ingest/url-fetch` (`fetchUrlSafely`), `@/lib/ingest/chunk`, `@/lib/jobs/driver` (`getJobDriver`, `resetJobDriver` for tests), `@/lib/jobs/dispatch`.
- Error reasons: `ValidationError` reasons `unsupported_type | no_text | corrupt_file | blocked_address | fetch_failed | fetch_timeout | unsupported_content_type`; `LimitExceededError` (413) `upload_too_large` (limit `MAX_UPLOAD_BYTES`), `response_too_large` (limit `URL_FETCH_MAX_BYTES`); malformed URL → `fetch_failed` with message "Enter a full http:// or https:// address."
- The route rejects bodies over 4.4 MB before buffering (ARCHITECTURE §10.3); `validateUpload` only checks bytes already read. `MAX_QUEUED_RUNS` is checked by the start-run-group command via `runs.countActive()`.
- Expected stderr noise in tests: Inngest SDK logs "Inngest function error ZodError" in the invalid-payload test; pdf.js logs "Indexing all PDF objects".

## Rulings after the T1.2 fix commit (393364e)
- Phase 3 Tasks that derive partial settings (plan lines ~2327, ~2332) MUST use `ScenarioSettingsBaseSchema.partial()`; `ScenarioSettingsSchema` is refined and Zod 4 throws on `.partial()` of a refined object. API.md R1 already says so.
- Text cleaning strips zero-width characters including U+200C/U+200D; this splits emoji ZWJ sequences and can affect Persian/Indic text in model output. Accepted for the English-first MVP; tracked in ROADMAP (i18n).

## Docs-keeper backlog (apply in Phase 6, docs only)
- ENGINE §0.2 and CONVENTIONS §5: replace `LlmError` wording with `UpstreamAiError` (reasons `output_invalid` 502, `provider_error` 502, `provider_unavailable` 503).
- API.md R1 example response shows `defaultSchedule`; the field is `defaultPreset`.
- DATA_MODEL §5 table places `RiskAssessmentSchema` in `report.ts`; it lives in `narrative.ts`.
- DATA_MODEL §1 `lib/utils/id.ts` → `ids.ts`; remove `job_events_seq_uq` and `relations.ts` mentions (if the T1.1 fix commit has not already done so).
- FOLDER_STRUCTURE.md: `lib/jobs/runtime.ts`, `lib/ingest/detect.ts`, `lib/ingest/parse/markdown.ts`, `lib/db/transitions.ts`, `lib/db/repositories/helpers.ts`; remove the nonexistent `app-meta` repository (if not already done by lane fix commits).
- ENGINE §17.6: short ids are the LAST 4 hex characters of the UUID.
- UI_DESIGN_SYSTEM §7.5: ChartSpec names follow ENGINE §17.9.

## Lane B follow-up (454fc6e) — facts for Phase 2
- Both drivers write exactly one `error` job event through `lib/jobs/failure.ts`; `JobDefinition.onFailure` never writes it. Under Inngest the final failure is thrown as `NonRetriableError` with `cause: { step, attempt, code }`; the `code` handed to `onFailure` is the AppError code (e.g. `UPSTREAM_AI`); messages are cut to 500 chars.
- Under Inngest a failed step surfaces to the handler as Inngest's `StepError`, while the inline driver passes the original error through. Therefore `instanceof JobCancelledError` works only inline: make cancellation a RETURN VALUE from inside the step callback (e.g. `{ cancelled: true }`) and branch on it in the handler.
- `step.retry` events carry `{ attempt, error }` (attempt = the one about to run); `error` events carry `{ step, attempt, message }`.
- NAT64 `64:ff9b::/96` is unwrapped and the embedded IPv4 re-checked; local-use `64:ff9b:1::/48` is blocked whole; SIIT `::ffff:0:a.b.c.d` is unwrapped.

## Lane A follow-up (1605267) — supersedes parts of "Lane A hand-off notes"
- Notes 1, 4, 5, 8 and 9 of the Lane A hand-off are superseded: `structuredCall` now REQUIRES a limiter (`StructuredCallDeps`; `createAiClient` is the public API); `latencyMs` starts when the limiter grants the slot; a bad mock context throws `InternalError` and writes no ledger row; an aborted signal rethrows `signal.reason` (ledger row status `failed`, error code `aborted`; no row if aborted before the call); empty/length/refusal finishes record `max_tokens` / `refusal` codes.
- Fallback policy: `fallback` only after two invalid replies. Exhausted 408/429/529/5xx, timeouts and network failures → `UpstreamAiError` `provider_unavailable` (503, retryable). Other 4xx incl. 409 → `provider_error` (502, not retryable). `provider_not_configured` is not retryable.
- `callBudgetMs` (optional, default 120 s) bounds retries within the step budget; retries stop when the next wait exceeds 30 s or the remaining budget; `details.retryAfterMs` is set when the provider sent retry-after. Lane B's Inngest mapping should turn `details.retryAfterMs` into `RetryAfterError` for the step; `output_invalid` and `provider_error` become `NonRetriableError`.
- 5.5 models receive no sampling parameters (`acceptsSampling` in `lib/config/models.ts`); AI SDK warnings are logged once per distinct message; after a `length` stop the repair doubles `maxOutputTokens` up to 2× the purpose budget.
- `UpstreamAiError.retryable` is true only for `provider_unavailable`. Logger redacts `promptText`/`completionText`; call records carry prompt text only when `LOG_PROMPTS` is on.
- All exported template data is deep-frozen (`lib/templates/freeze.ts`).

## T1.1 fix commit (6b6d124) — contract changes (authoritative over the Phase 1 hand-off)
- `posts.setHotScores(runId, scores)` (run id is new). `PostQuery = { runId, round?, platform?, segmentId?, community?, threadId?, order?, cursorSeq?, limit }` with `PostOrder`; `afterSeq`/`beforeSeq` are gone; thread mode returns root + replies in seq order.
- New `reports.findHeader(id)` → `{ id, scenarioId, status, progress } | null`; `interviews.findHeader(id)` → same plus `runId`. Registry = 96 keys + `transaction`.
- `posts.origin_post_id` (nullable FK → posts, set null) for per-run seed copies; `NewPostRecord.originPostId`. Timestamps are `timestamptz(3)` via `timestampMs()`; all descending indexes are `DESC NULLS FIRST`; 10 FK indexes added; cost columns carry `<table>_cost_ck` (`>= 0` and not NaN); `assertSpend` throws `ValidationError`.
- Every write-path schema failure is `ValidationError` with `{ issues }` (never a raw ZodError); `worlds.clearPopulation` throws CONFLICT `world_has_run_groups` when run groups exist; `runs.addCost`/`worlds.addCost` reject NaN/negative/infinite deltas.
- Removed: `isTerminalRun`, `optionalTimestamp`. New exports: `timestampMs`, `costCheck`.
- Migration 0001 was regenerated (unreleased). Local PGlite directories created before 2026-10-19 need `pnpm db:reset` (documented in DEPLOYMENT §11.1 and README).
- Still unindexed FKs (accepted for MVP, tracked for T1.7/ROADMAP): `posts.run_event_id`, `job_events.scenario_id`, `llm_calls` world/report/interview FKs, `interviews.scenario_id`/`agent_id`, `runs.scenario_id`.
- ENGINE §8 / §5.4 still describe world-level seed posts in feeds; docs-keeper updates them to the per-run copy model.

## Ruling after the T1.2 re-review: scenario settings schemas
- `ScenarioSettingsBaseSchema.partial()` re-applies field defaults and would clobber stored choices on PATCH/create merges. Phase 3 MUST use a defaults-free `ScenarioSettingsPatchSchema` (added in T1.7) for R1 bodies and R4 patches: `{ ...templateDefaults, ...ScenarioSettingsPatchSchema.parse(body) }`. API.md R1/R4 and the earlier ruling in this file are superseded accordingly.

## Lane A re-review (1605267) — verdict READY; Phase 2 step-deadline pattern
- `callBudgetMs` is per attempt and bounds retries/waits only; the per-try timeout is 60 s. The AI layer does not enforce a step ceiling: Phase 2 steps MUST create one `AbortController` per step and pass `AbortSignal.any([AbortSignal.timeout(stepDeadline), controller.signal])` to every call, abort on the first non-recoverable error, and treat a non-`AppError` abort reason as a transient step failure. One `createAiClient` per step (limiter, mock cache and price warnings are per client).
- `output_invalid` is non-retryable: a single invalid reply on a no-fallback purpose fails the step (then Resume), per ARCHITECTURE §12.
- T1.7 Part C adds: `provider_unavailable` + `details.retryAfterMs` → Inngest `RetryAfterError`; no ledger row for calls never granted a slot; warning sinks isolated; event `issues` never contain model text.

## T1.8 — Lane B hardening backlog (from the Lane B review; run on main after T1.7)
Important (must, before Phase 2 uses chunkText/drivers and before Phase 3 exposes upload/URL routes):
- I1 ReDoS: `parse/text.ts` trailing-whitespace regex → `(?<![ \t])[ \t]+$` /gm; `parse/markdown.ts` IMAGE regex → `/!\[[^[\]]*\]\([^()]*\)/g`; time-bounded adversarial tests (4 MB inputs < 500 ms).
- I2 Zip/PDF bounds: DOCX cap ≈ 10 MB; enforce REAL inflated size per entry with `zlib.inflateRawSync(slice, { maxOutputLength })` against a shared budget before mammoth; cap PDF pages (e.g. 200) and total extracted chars; ARCHITECTURE §10.3 updated.
- I3 HTML bounds: before Readability refuse depth > 100 or > 100k elements, pass `maxElemsToParse`, wrap in try/catch → `ValidationError('corrupt_file')`; parse-size budget below the 5 MB download cap.
- I4 Chunker: accept a paragraph/sentence break only if it leaves ≥ maxChars/2 of the window; else whitespace, then hard cut; tests with the transcript and blank-line-every-12.5k inputs; ENGINE §2.1 one-line note.
- I5 Inngest failure handler idempotent: `step.run("error-event")` then `step.run("on-failure")`; test invoking the failure handler twice writes one `error` event.
- I6 Log the original error once per failed job in both drivers (`logger.error("job failed", { job, eventId, step, attempt, err })`; Zod issues paths only); Inngest final failure keeps the original as `cause` chain for logs.
Minor (do in the same task): M1 clear cached rejected `refs` in progress reporter; M2 `setProgress(id, progress, statuses)` single conditional UPDATE repository methods + projection for `assertNotCancelled`; M3 wrap scheduler in try/catch and reset `worker`; M4 DNS under the deadline + try next address; M5 check headers before body, destroy unread bodies; M6 `fetch_failed` carries `cause` and logs `{host, outcome}`; M7 code-point-safe cuts in `failure.ts`, `upload.ts` (trim stem not extension), `chunk.ts`; M9 generic message for non-AppError job errors; M11 API.md §6.2/§6.4 signatures; CONVENTIONS §2 / ARCHITECTURE §5 list the driver singleton; pdf.js `verbosity: 0`.

## T1.1 re-review (6b6d124) — verdict READY; rulings for T1.7 Part D
- Seed copies keep synthetic initial likes via `posts.base_like_count` (copied from the template); `like_count = base_like_count + reactions`.
- Repository owns seed materialisation: `posts.listTemplates(worldId)`, `posts.materializeSeeds(runId)` (idempotent INSERT…SELECT…ON CONFLICT DO NOTHING), check `origin_post_id is null or (run_id is not null and kind = 'seed')`. Phase 2 run init calls `materializeSeeds` as its first step.
- `setHotScores` via `jsonb_to_recordset`; non-finite scores rejected. `reports.setProgress` / `interviews.setProgress` conditional updates; `assertNotCancelled` uses a projection. Partial index on `llm_calls` for non-mock rows.
- Open for later: real-Postgres concurrency suite (skipped unless `TEST_DATABASE_URL`), `lib/db` branch coverage to ≥ 80% (T1.7 Part A), remaining tiny-table FK indexes.

## Phase 1 exit (T1.7: 3e9026d, 70bcce3, eda7811) — facts for Phase 2/3/4 implementers
- Coverage gate enforced: 80% statements/branches/functions/lines on `lib/**` (`vitest.config.mts`); `tests/stubs/server-only.ts` aliased; new Phase 2/3 code must keep `lib/jobs` and `lib/db` above the gate (add behaviour tests with job definitions and repositories).
- Repository registry: 101 keys + `transaction` (adds `posts.listTemplates`, `posts.materializeSeeds`, `reports.setProgress`, `interviews.setProgress`, `runs.findHeader`; `RunHeader` type). `posts.base_like_count` + `posts_origin_ck`; `setHotScores` rejects non-finite; `addRunCost` rejects fractional call counts; partial index `llm_calls_real_created_idx`.
- Schemas barrel: id arrays are `SCENARIO_TEMPLATE_IDS`, `REPORT_TEMPLATE_IDS`, `RUN_PRESET_IDS` (plans that say `SCENARIO_TEMPLATES` etc. from the schemas barrel mean these); `ScenarioSettingsPatchSchema`/`ScenarioSettingsBaseSchema` exported; `MODEL_FAMILIES_WITHOUT_SAMPLING` (prefix matching) replaces the exact-id set.
- AI layer: `MAX_PROVIDER_RETRY_AFTER_S`; `llm.ledger_write_failed` warning — the engine must turn it into a job event AND still add the cost to the run/world so caps never undercount; `provider_unavailable` + `details.retryAfterMs` → Inngest `RetryAfterError`.
- Seed posts: world build writes templates with `like_count` and `base_like_count` both set; run init calls `posts.materializeSeeds(runId)` first.
- Local PGlite directories created before T1.7 need `pnpm db:reset`.
- T1.8 M2 (`setProgress`) is already done by T1.7 Part D5; T1.8 skips it.

## T1.7 review (READY) — corrections and small follow-ups
- Correction to the Phase 2 plan: the world-build seed-post step (plan line ~4256) must write `baseLikeCount: s.likes` as well as `likeCount`/`engagement`; "other counters at zero" (line ~7262) is inaccurate (counters are copied). Lane A applies this in T2.5b. In the same task Lane A may touch `lib/db/repositories/posts.ts` to (a) make `materializeSeedPosts` set `base_like_count = template.like_count` (one source of truth), (b) add `baseLikeCount` to `POST_CONTENT_COLUMNS`, (c) add a partial unique index `(run_id, origin_post_id) where origin_post_id is not null` as the copy arbiter (new migration; docs-first in DATA_MODEL).
- Lane A G2 prep items (in `lib/ai/structured.ts`): set a `granted` flag inside the limiter task so a throw after the provider call is never reported as `unsent`; cap each event issue line at `ISSUE_MAX_CHARS` and mask record keys that come from the reply; use `Promise.resolve(x).catch(...)` for warning-sink isolation; extract issue/warning helpers to keep the file well under 800 lines.
- Phase 3: merge settings with an `undefined`-dropping helper and parse R1/R4 bodies with `ScenarioSettingsPatchSchema.strict()`.
- Gates: `pnpm check` now runs `test:coverage`; CLAUDE.md gate list updated. Per-folder thresholds for `lib/db/**` and `lib/jobs/**` are a Phase 5 item.
- Doc nits: `acceptsSampling` uses substring matching like the SDK; `MAX_PROVIDER_RETRY_AFTER_S` lives in `lib/jobs/drivers/inngest.ts`.

## Rulings after Phase 2 G1 (T2.0, T2.1a–c landed: 2815902, 1ef10f0, e0086b7, c7f8b9d, ba16f11)
- `llm.ledger_write_failed`: the ledger sink retries the insert once (short backoff); if it still fails, the per-step AI client's warning handler (T2.11c per-step context, which knows the run/group/world ids) writes a `warn` job event `{ costUsd, model, attempt, errorMessage }` AND charges the cost to the step's run/group/world. DATA_MODEL §4.21 invariant becomes `cost_usd >= sum(llm_calls)`; any difference is explained by `llm.ledger_write_failed` events (update DATA_MODEL in T2.11c, docs-first).
- Knowledge pipeline: `merge-entities` writes the merged graph (plan D4); `finalize` only transitions status and writes the summary event. T2.2e updates ENGINE §2.3 step 8 first.
- Step names stay kebab-case without `_` or `%` (`llmCalls.sumByRef` matches prefixes with SQL `LIKE`).
- Registry is 112 keys + `transaction` after T2.1c (11 engine gap-fill methods). Migration 0002 (`kg_chunk_extractions`) is additive; no local reset needed.
- ESLint: `process.env` ban preserved via `PROCESS_ENV_RESTRICTION`; `lib/engine/**` and `lib/ai/mock/**` also forbid `Math.random`, `Date.now`, `new Date()` (clock/rng injected).
- G2 (T2.2a–e) also owns the `lib/ai/structured.ts` hygiene items from the T1.7 review and a formatting-only commit for `tests/integration/contracts/phase1.test.ts` and `lib/engine/random.test.ts`.

## G1 review (READY with fixes) — G3's first commit `fix(engine): G1 review follow-ups` (before T2.6 consumers)
- `EngineLimits`/`engineLimits` gain `feedHalfLifeHours: env.FEED_HALF_LIFE_HOURS`; drop `FEED.halfLifeHours`; T2.6c reads `ctx.limits.feedHalfLifeHours`; test.
- `lib/db/repositories/run-data.ts`: `listExposures`/`listReactions` (and any "deterministic order" read) join `agents`/`posts` and order by `(round, posts.seq, agents.index)`; `sumLedger` prefix match uses `starts_with()` or escapes `_ % \`; `resetRunRound` guards `round >= 1` (never deletes seed copies) and documents the `run_rounds` row; `addGroupCostOfRun`/`updateRunState` throw `NotFoundError` for a missing run; split `engine-gaps.test.ts` into focused tests covering all six reset tables on BOTH replicas and the untested `updateState` branches.
- `context.ts`: ledger sink tests for world / scenario / failed-batch rows; default `signal: ctx.signal` inside the `ctx.ai` wrapper so a call site cannot omit the step deadline; move `STEP_GUARD_LIMIT` to `lib/config/limits.ts`; reuse the `Json` type.
- `hash.ts` `canonicalJson`: throw on non-plain/non-finite values; do not round integers. `guards.ts`: `assertNever` message without `JSON.stringify(value)`; tests for `must`/`assertNever`; `constants.test.ts` pins values vs ENGINE §20; `text.ts` uses `INGEST_LIMITS.charsPerToken`.
- Contract test `tests/integration/contracts/phase1.test.ts` also asserts `runs.findHeader`, `reports.setProgress`, `interviews.setProgress`, `posts.baseLikeCount`, the `*_IDS` arrays, `ScenarioSettingsPatchSchema`/`BaseSchema`, `MAX_PROVIDER_RETRY_AFTER_S`, and the DB objects `posts_origin_ck`, `llm_calls_real_created_idx`.
- With T2.11c: ledger retry-once (idempotent: pre-assigned row ids + `ON CONFLICT DO NOTHING`), warn job event + charge on final failure.
- Docs-keeper backlog additions: ARCHITECTURE §7 `EngineContext`/`StepResult` shapes; ENGINE §1 PRNG vectors live in `lib/utils/rng.test.ts`; DATA_MODEL staging retention (chunk step clears staging at start; decide whether finalize clears); FOLDER_STRUCTURE new files; note lock order runs→group for Phase 3's cancel command.

## Rulings after Phase 2 G2 (T2.2a–e landed: 12c2fb5, a6acdc2, 2a7804d, 6e9088d, 079ee24, d5236e2, 8e6a7ba)
- `prepareSeed` reuses the ingest text normaliser (`@/lib/ingest/parse/text`) so pasted text and the same text uploaded as `.txt` produce identical hashes (supersedes plan decision D32). G3 applies it in its first commit; test: paste vs upload of the same text → same `contentHash`.
- Knowledge `finalize` transitions status, clears staging and marks seeds extracted (no graph write) — as implemented; DATA_MODEL §4.3a/§8.1 state it.
- Structured-call hygiene as implemented: `broken` attempt kind (throw after the slot is granted → `failed` row + original error rethrown); event issue path segments not declared by either schema layer are masked with `*`, lines capped at 300 code points; warning sinks via `Promise.resolve(x).catch(...)`; untrusted refs limited to one 120-char line.
- Docs-keeper backlog: ARCHITECTURE §12 "invalid analyst output fails the step" → "purposes without a fallback"; non-Latin-only names normalise to "" and are dropped (English-first; ROADMAP i18n).
- T2.11c: the per-step `onWarning` handler returns the job-event write promise (so sinks are awaited/isolated correctly).

## G2 review (READY) — G4's first commit `fix(engine): G2 review follow-ups` (before the round engine)
- Merge rule (docs-first, ENGINE §2.3 step 3): never auto-merge two names whose ordered digit tokens differ ("Gen 2" vs "Gen 3", "2025" vs "2026"); such pairs go to `askPairs`.
- `nameIndex` is built in two passes: primary names and member-mention names first, aliases second (an alias must never capture an exact entity name); test with the "Kestrel Paddles"/"Kestrel" case.
- `isolatedWarnings` tracks pending sink promises; `structuredCall` flushes them before returning (or `recordAll` awaits the sink for `llm.ledger_write_failed`), so the T2.11c charge can never land after the step ends.
- `escapeUntrusted` uses `/<\s*\/?\s*untrusted/gi` (update ENGINE §0.5 first); kg-merge prompt says the pair number is in `ref="pair N"`.
- `extract-batch`: upsert each chunk's staging row as its call returns and skip already-staged chunks on retry; count fallbacks and fail the extraction (`failExtraction`) when every chunk fell back; `merge-entities` asserts the staged row count equals `expectedChunks` passed from the chunk step.
- Surrogate-safe cuts in `issues.ts:46` and `structured.ts:274` (use `truncate`); merge counters count merges (unions), not pairs; ranking comparator final tiebreak on key; aliases kept by frequency before the cap of 12 (document the cap).
- Tests: multi-chunk/multi-seed extraction (3 batches), both fallback lambdas, `kg.truncated`, null `subjectHint`, batch retry idempotency, chunk step clearing stale staging, no-seed scenario, one failing call in a batch, relations and quotes asserted in the integration test; keep a small merge fuzz property test (unique keys + determinism).
- Deferred (ROADMAP/perf): inverted trigram index for `planMerge` (O(C²) today; bounded by MAX_SEED_CHARS — give `MAX_SEED_CHARS` a max in ENV_TUNABLES, e.g. 2,000,000); exact-span quote anchoring; `normalizeName` transliteration via `foldAccents`.

## Fix-forward reviews of T1.9 (c7db789) and T4.1 (783a716) — 2026-10-24
- T1.9 kept. New task **T1.10** (Sonnet, worktree): refuse encrypted PDFs; locate stream dictionaries structurally (bracket/string-aware) instead of the 4 KB "last obj" window; nested-zlib check for image streams too; refuse LZW/RunLength on non-image streams; `INGEST_LIMITS.maxReadabilityElements` = 12,000 with plain-text fallback above it; ARCHITECTURE §10.3 states real guarantees. Full isolation remains ROADMAP v1.1 (Worker threads).
- T4.1 kept. Fix-forward folded into T4.2 (`fix(ui): T4.1 review follow-ups`): gallery e2e must run in CI behind `ENABLE_DEV_UI`; `psmTable`/`demandTable` helpers carry PSM markers, acceptable range and the Gabor-Granger peak; low-contrast viz colours last or always direct-labelled; fixed `domain` prop for live trajectory charts; raw numbers in CSV/Markdown exports; nav-link segment match; fewer client components.
- Cross-lane: the strict nonce CSP (T3.1 Task 10) requires the root layout to pass the `x-nonce` to `next-themes` and any inline scripts; Lane C owns this in T4.2. The server CSV export (Lane B) must reuse the same formula-injection guard as `components/shared/table-format.ts` and export raw numbers.

## T2.10a–b interview math (merged 2026-10-24)
- Docs-keeper: ENGINE §18.4–§18.6 must state: a PSM crossing at or below zero at the first price returns that first price; zero-demand elasticity = 0; representatives can fall back to unmapped rows; MaxDiff design guarantees each item ≥ 3 appearances and distinct 4-item sets, not full pair balance; Gabor-Granger `revenueMaxPrice` is null when revenue is zero at every price; non-integer/out-of-range ratings are excluded and counted.
- Deferred Minors: choice distributions keyed by label (alphabetical) rather than option order; `best_worst` questions report only via `maxdiff`; `estimatePanelCost` prices the last partial batch as full.

## T2.9a–b report engine part 1 (merged 2026-10-24) — rulings for T2.9c–f
- Prediction confidence for count/unbounded metrics (`counts.posts`, `virality`, …): `confidence = clamp01(1 − (p90 − p10) / max(|median|, 1))`; bounded metrics keep the ENGINE §17 ranges. Docs-first: add to ENGINE §17.
- Verdict with all medians null: `conditional_go` with the condition "Insufficient simulated evidence — rerun with more replicas or agents" (document in ENGINE §17.5).
- Writer verdict overrides must cite a pack marker (`[[P…]]`/`[[N…]]`); uncited overrides are ignored and `clamped: true` is logged in the audit. The mock writer and `toWriterVerdict` include a marker when they request a move.
- Assemble: pass `quoted.size` (from `quotedRefs`) to `topUpQuotes` and count added quotes from the block. `quoteMatches` rejects stitched fragments < 12 chars; quotes < 20 chars validate but do not count toward the ≥ 10 minimum.
- Facade exports `buildChartTables`, `ChartTable`, `ChartTables` from `./report/charts`.
- Deferred Minors: a fake quote in an uncited paragraph is kept (unattributed); backtick/italic/`<q>` quotes not treated as quotes.

## T2.10c–e interview steps (merged 2026-10-24) — binding for T2.11 / T3.3
- run-panel job: `panelBatches` → `panelBatchStep` per batch SEQUENTIALLY (read-modify-write on `answers`) → `panelAggregateStep`; `failPanel` is `onFailure`.
- T2.11 also fixes (schema/repo changes, docs-first): persist a panel seed ordinal at creation instead of relying on UUID v7 order (`panelOrdinal`); `failPanel` stores cost spent so far; escape panel options and `productLabel` in prompts; make the 40-turn chat cap atomic.
- Chat route (T3.3): set `x-pws-interview-id` from `answerInterview`'s `interviewId`; pass `request.signal` as `signal`; generic client error text `CHAT_ERROR_TEXT`. `interview_chat` goes through `createChatStreamer` (docs-keeper: ENGINE §18). Replica selection is the caller's job (default replica 0). Phase 3's `createPanel` mirrors the helper in `tests/integration/helpers/engine-factories.ts`; `resolvePanelAgents` is the facade for panel creation.
- Test gaps to close in T2.11f: `failPanel`, panel retry skipping answered agents, mid-stream chat failure via `answerInterview`, `run_not_started`, end-to-end MaxDiff panel.

## G7 run lifecycle (merged on main, review fix 2489e90) — rulings and T2.11 inputs
- Rulings: no second auto-report when the group already has a report in queued/running/ready (implemented in T2.9c–f); estimate keeps the +10% boost inside the cap (ENGINE §16.3 updated in T2.9c–f).
- T2.11 MUST add a `dispatchCount` fence: capture `runs.dispatch_count` at job start and compare in every gate so an old job cannot continue after a resume; rely on Inngest `cancelOn` too.
- run-simulation job order: `initRunStep` → per round: events → batches → settle (`batchStop`) → narratives (never after a stop) → `finalizeRunStep({ runId, stop })`; `onFailure` = `failRun` (idempotent, handles queued replicas). After finalize/failRun send follow-ups: auto-report event when `reportId` non-null, dispatch request keyed on `dispatchCount`. After `cancelRunGroup`: Inngest cancel event for `signalRunIds`, then dispatcher; after `resumeRunGroup`: dispatcher.
- Facade must re-export `estimateRunGroup`, `estimateRunGroupForSize` (pure no-world form for R15), `cancelRunGroup`, `resumeRunGroup`.
- Test helpers: `tests/integration/helpers/canonical.ts` exports `LAUNCH_EVENT`, `replicaSetup`, `finishedGroup` (ids), `finishedGroupRecord` (record, interview tests), `canonicalRun`. Engine integration tests are slow (10–20 s per world): share one test engine per describe.

## T2.9c–f report engine part 2 (on main, review fix 2e97d72) — 2026-10-25
- Ruling: keep the `sqrt(min(1, n/5))` sample-size factor in count-metric prediction confidence; only the range changed (`max(|median|, 1)`). ENGINE §17 to state the full formula.
- Report LLM calls carry `refType: "report"` and no `runId` (never charged to runs/groups). Audit inputs come from job events (`report.section_written`, `report.section_failed`, `report.summary_written`, `report.verdict_clamped`): the driver must persist step events.
- Test helpers: `reportGroup(ctx, { replicas })` (finalized replicas) in `canonical.ts`; `tests/integration/helpers/report-job.ts`.
- Deferred Minors: section cost `sumByRef` prefix ambiguity; every section prompt lists all chart keys; retry keeps original `startedAt`; pack size bound (~0.5 MB at max) undocumented.

## UI T4.4 + T4.5 (merged 2026-10-25) — binding for T3.3
- R23 report GET must carry every chart table in `series`, keyed by full series key, in the `ChartSources` shape of `features/reports/chart-data.ts`: series entries, `lifts`, `hist:*`, `sov:*` (+ subject), `psm:*`, `gg:*` — use the engine's `buildChartTables`; plan PD-31 is superseded. R23 also returns `citedPosts`.
- Run/report pages build Markdown/CSV exports in the browser; R24 server export remains for API clients and must use the same formula-injection guard and raw numbers.
- PostDto carries optional `title` (forum thread roots). Serve world segment colour slots with run group and report payloads so segment colours match across pages (else UI assigns by first appearance).
- Export `expandSchedule` (or round windows) from `@/lib/engine` for the run page.
- T4.7.5 removes: `features/runs/{contract-stub,fixtures,fixture-posts,stub-actions}.ts`, `features/reports/{contract-stub,fixtures,fixture-parts,stub-actions}.ts`, fixture-only loaders in `app/runs/[groupId]/load.ts` and `app/reports/[id]/page.tsx`, `USE_FIXTURES` in `playwright.config.ts` webServer env, plus the worlds/interviews/knowledge stubs listed earlier and `app/api/fixtures/interviews`.

## T3.3 merged (1f844ad, 2026-10-28) — UI cut-over list (binding for T4.7)
Replace every "Contract stub":
- Actions: `features/worlds/actions` (`createWorldAction`, `rebuildWorldAction`, `updateWorldSpecAction`); `features/runs/actions` (`createRunGroupAction`, `estimateRunGroupAction` incl. `{ agents, replicas, schedule }`, `draftVariantAction`, `cancelRunGroupAction`, `resumeRunGroupAction`); `features/reports/actions` (`createReportAction`, `retryReportAction`); `features/interviews/actions` (`createPanelAction` with `dryRun`, `retryPanelAction`); `app/actions/examples.ts` `tryExampleAction` (result `stage`: extracting | ready | building_world | running).
- Queries/routes: `features/worlds/queries` `getWorldView` (R11); `features/runs/queries` `loadRunGroupSnapshot`, `expandRunGroup`, `runGroupEtag`, `getRunView`, `getRunRounds`, `getRunPosts`, `getAgentStates`, `getVariantDraft` (R16, R19–R21, agent-states); `features/reports/queries` `getReportView` (R23), `features/reports/export` `exportReport` (R24); `features/interviews/queries` `getInterviewView` (R28); `POST /api/interviews` (R26, header `x-pws-interview-id`); `features/settings/queries` `getSpendSummary`.
- Wire-shape deltas: panel `{ selection, questions, runId, replicaIndex }`, progress `{ answered, total }`; chat `agent` is `AgentSummaryDto`, `transcript` stored; R16 `rounds: [{ round, startMinute, hours }]`, `segments: [{ id, name, colorSlot }]`; R23 `series: ChartSourcesDto`, `citedPosts: PostDto & { runId, replicaIndex }`; R26 stream parts are `text-start`/`text-delta`/`text-end`/`[DONE]` (no start/finish).
- Delete: all `contract-stub.ts`, `stub-actions.ts`, `fixtures*.ts`, `fixture-*.ts`, `hub-fixture.ts`, fixture-only loaders, `app/api/fixtures/interviews`, `USE_FIXTURES` (env schema, `.env.example`, test env, `playwright.config.ts`). Remove the flag entirely.
- Decisions to keep: tryExample continues after the response via `after()` and starts only the baseline variant; quota panels resolve to an `agents` selection; R21 `round=0` returns the replica's seed copies.
- Known follow-ups: `PanelSelection` engine/wire shape mismatch mapped in the command (document); possible duplicate world/group on double-click of "Try an example"; thread mode caps at 500 posts; zero-setup demo now runs a real quick run on one inline worker (e2e must run with `CI=1` single worker).
