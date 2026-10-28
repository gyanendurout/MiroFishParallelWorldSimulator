# Parallel World Simulator — API

Status: v1.0 (2026-10-18) · Derived from `docs/design/DESIGN.md` v0.3 (§3, §7, §9). On conflict DESIGN wins and this file is corrected.
Audience: engineers and agents implementing `app/api/**`, `features/*/actions.ts`, `features/*/commands.ts` and `lib/jobs/**` without reading code. Table and JSON shapes referenced here are defined in `docs/DATA_MODEL.md` (§n = that file's section when prefixed "DM"); algorithms in `docs/ENGINE.md` ("EN").
Decisions this file had to make where DESIGN is silent are marked **(spec decision)**.

Contents: 1 Conventions · 2 Route catalogue · 3 Routes in detail · 4 Streaming, health, Inngest and access routes · 5 Progress and live-log contracts · 6 Jobs (Inngest events and functions) · 7 Server actions · 8 Access gate

---

## 1. Conventions

### 1.1 Envelope
Every JSON response (success or error, every status code) uses one envelope. Types live in `lib/utils/api.ts`.

```ts
type ApiOk<T>  = { ok: true;  data: T };
type ApiErr    = { ok: false; error: { code: ApiErrorCode; message: string; details?: unknown } };
type ApiResult<T> = ApiOk<T> | ApiErr;
```

- `message` is plain English for the UI ("File too large (max 4 MB)"); never a stack trace, SQL, prompt text or secret.
- Non-JSON responses: the Markdown export (`text/markdown`), the interview chat stream (`text/event-stream`) and `/api/inngest` (SDK-owned). Their **errors before the body starts** still use the JSON envelope.
- Every response sets `cache-control: no-store` and echoes `x-request-id` (incoming header or a new UUID v7).
- Route handlers are thin: parse with Zod → call a command/query → wrap with `ok()` / map thrown `AppError` with `toErrorResponse()`. Unknown errors become `INTERNAL` and are logged server-side with the request id.

### 1.2 Error codes
| Code | HTTP | When | `details` |
|---|---|---|---|
| `VALIDATION` | 400 | Body, query or params fail Zod; unsupported file type; blocked or unfetchable URL; event outside the schedule; bad cursor | `{ issues: { path: string; message: string; code: string }[] }` or `{ reason: string }` |
| `NOT_FOUND` | 404 | Id does not exist (or belongs to another scenario than the path implies) | — |
| `CONFLICT` | 409 | Transition not allowed in the current state (§3 per route); duplicate seed; question/template locked; delete while jobs are active | `{ reason: string; status?: string }` |
| `LIMIT_EXCEEDED` | 413 / 422 / 429 | 413: request or file over the byte cap. 422: a domain limit (agents, rounds, replicas, seed characters, events, per-replica or per-group cost cap). 429: run queue full (`MAX_QUEUED_RUNS`) or access-code throttle | `{ limit: string; max: number; actual?: number; reason?: string }` (`reason` for the ingest limits: `upload_too_large`, `response_too_large`, `too_many_pages`) |
| `UPSTREAM_AI` | 502 / 503 | 502: provider error on a synchronous call (interview chat). 503: provider not configured for a live start (`reason: "provider_not_configured"`) or unavailable (`reason: "provider_unavailable"`) | `{ provider: string; reason: string; retryAfterMs?: number }` (`retryAfterMs`: the wait the provider asked for, when it sent `retry-after`) |
| `UPSTREAM_DB` | 503 | Database unreachable, pool timeout, serialisation failure after retry | — |
| `INTERNAL` | 500 / 503 | 500: anything unexpected. 503: the job could not be enqueued (`reason: "job_enqueue_failed"`) | `{ reason?: string }` |
| `UNAUTHORIZED` | 401 | `ACCESS_CODE` is set and the access cookie is missing, expired or invalid (§8); wrong access code at login | — |

Background-job failures never surface as HTTP errors: they set the aggregate's status to `failed` with `error: ErrorInfo` (DM §5) and write an `error` job event.

### 1.3 Pagination (cursor)

- List endpoints accept `cursor` (opaque string) and `limit` (default 50, min 1, max 200) and return `data: { items: T[]; nextCursor: string | null }`.
- A cursor is `base64url(JSON.stringify({ v: 1, k: [sortValue, id] }))` over the endpoint's stable order (always tie-broken by `id` or `seq`). Clients must treat it as opaque; a malformed or foreign cursor returns `VALIDATION` (`reason: "bad_cursor"`).
- Filters are part of the request, not the cursor; changing a filter means starting without a cursor.
- Incremental feeds use `afterSeq` instead of a cursor where noted (posts, logs) so polling fetches only new rows.

### 1.4 Polling guidance (DESIGN decision 8)
| Situation | Interval |
|---|---|
| Something is `queued`/`running`/`ingesting`/`building`/`generating` and the last poll changed state | 2.5 s |
| Three consecutive polls returned 304 or identical `progress.version` | back off 2.5 → 5 → 10 s (cap 10 s); reset to 2.5 s on any change |
| Tab hidden (`document.visibilityState = "hidden"`) | paused; one immediate poll on return |
| Terminal state reached | stop |
| Network or 5xx error | 2.5 → 5 → 10 → 20 s; after 3 failures show the inline error state; keep the last good data |

Status endpoints (`GET /api/run-groups/:id`, `GET /api/runs/:id`, `GET /api/scenarios/:id`, `GET /api/worlds/:id`, `GET /api/reports/:id`, `GET /api/interviews/:id`) return a weak `ETag` (`W/"<updatedAt ms>-<progress.version>-<last log seq>"`) and answer `If-None-Match` with `304` and no body. **(spec decision)** Clients poll with TanStack-style hooks in `features/*/hooks.ts`; the UI applies at most one visual update per completed batch (UI_DESIGN_SYSTEM P5).

### 1.5 Idempotency
| Endpoint class | Rule |
|---|---|
| Create (`POST /api/scenarios`, `/scenarios/:id/worlds`, `/run-groups`, `/reports`, `/interviews/panel`) | Optional `requestId` (UUID) in the body. A repeat with the same `requestId` returns **200** with the existing resource and `replayed: true`, emits nothing, and ignores any differences in the body. Without `requestId` every call creates a new resource. Server actions always send a `requestId` generated when the form mounts. **(spec decision: body field instead of a header so actions and routes share it)** |
| Start / transition (`extract`, `rebuild`, `cancel`, `resume`, `retry`) | State-idempotent: repeating a start while the job is already running returns **202** with `alreadyRunning: true`; repeating `cancel` on a cancelled or finished group returns **200** with `cancelled: 0`; `resume` with nothing to resume returns `CONFLICT`. |
| Events | Every emitted event carries a deterministic Inngest event `id` (§6.1), so a retried HTTP request or command cannot start a job twice within Inngest's 24 h dedupe window; the inline driver applies the same dedupe in memory. |
| Seeds | Uploading identical text twice to one scenario returns `CONFLICT` (`reason: "duplicate_seed"`, unique `content_hash`). |

### 1.6 Limits (enforced in commands, not only in the UI; values in `lib/config/limits.ts`, env-overridable where named)
| Limit | Value | Error |
|---|---|---|
| Upload file size (`MAX_UPLOAD_BYTES`) | 4,194,304 bytes per file; whole request ≤ 4.4 MB (Vercel body cap 4.5 MB) | 413 `LIMIT_EXCEEDED` |
| Upload types | PDF (`%PDF-` magic), DOCX (ZIP magic `PK\x03\x04` containing `word/document.xml`), TXT and MD (valid UTF-8, no NUL bytes, extension `.txt`/`.md`/`.markdown`) | 400 `VALIDATION` (`reason: "unsupported_type"`); scanned PDFs without a text layer: `reason: "no_text"`; damaged files and files past the parser bounds of ARCHITECTURE §10.3 (zip or stream bombs: 10 MB inflated per Word file, 64 MB of PDF streams plus 128 MB of PDF images; stacked stream filters, encrypted PDFs ("Encrypted PDFs are not supported."), LZW or RunLength streams that cannot be measured, inconsistent ZIP directories, too many entries or streams): `reason: "corrupt_file"` |
| PDF pages (`MAX_PDF_PAGES`) | 200 | 422 (`reason: "too_many_pages"`) |
| URL ingestion | `http:`/`https:` only; ports 80, 443, 8080, 8443; DNS resolved and every address checked against blocked ranges (loopback, private RFC 1918, CGNAT 100.64/10, link-local incl. 169.254.169.254, multicast, `::1`, `fc00::/7`, `fe80::/10`, IPv4-mapped IPv6 of those); connect to the vetted IP (no re-resolution); redirects followed manually ≤ 3, each re-validated; 10 s total timeout (each vetted address gets a slice of it, at least 2 s, before the next is tried); response cap 5,242,880 bytes; HTML parsed up to 3,145,728 characters (`HTML_PARSE_MAX_CHARS`), 100 levels and 100,000 elements; content types `text/html`, `application/xhtml+xml`, `text/plain`, `text/markdown` | 400 `VALIDATION` (`reason: "blocked_address" \| "fetch_failed" \| "fetch_timeout" \| "unsupported_content_type" \| "corrupt_file"`), 413 over either cap (`reason: "response_too_large"`) |
| Seeds per scenario (`MAX_SEEDS`) | 20 | 422 |
| Seed text per scenario (`MAX_SEED_CHARS`) | 300,000 characters (sum of `char_count`); a single document with more is refused when it is parsed | 422 |
| Pasted text | 50–300,000 characters | 400 / 422 |
| Question / title / description | 20–300 / 1–120 / ≤ 2,000 characters | 400 |
| Agents N (`MAX_AGENTS`) | 20–300 | 422 |
| Rounds (`MAX_ROUNDS`) | 1–30 (custom hours each 1–48) | 422 |
| Replicas | 1–7 (default 3) | 422 |
| `maxActivePerRound` | 5–120 (default 40) | 422 |
| Events per run group (`MAX_EVENTS`) | 24; content ≤ 800 chars | 422 / 400 |
| World variables | ≤ 12 keys; key `^[a-z][a-z0-9_]{0,31}$`; value string ≤ 80, number or boolean | 400 |
| Per-replica cost cap | 0.01 ≤ `config.maxCostUsd` ≤ `MAX_REPLICA_COST_USD` (default 2.00) | 422 |
| Per-group cost cap | `config.maxGroupCostUsd` ≤ `MAX_RUN_GROUP_COST_USD` (default 10.00); creation is refused when `estimate.usd.group` exceeds it | 422 (`limit: "group_cost_cap"`) |
| Concurrent replicas | `MAX_CONCURRENT_RUNS` = 3 replicas running at once (others wait `queued`, §6.4) | — |
| Queued + running runs (`MAX_QUEUED_RUNS`) | 28 globally **(spec decision)** | 429 |
| Report inputs | 1–4 run groups of one scenario (first = baseline) | 400 / 422 |
| Panel | 1–300 agents, 1–20 questions | 422 |
| Chat | message 1–2,000 chars; ≤ 40 user turns per chat | 400 / 422 |
| Model overrides | `config.models.*` must be in `ALLOWED_MODELS` (`lib/config/models.ts`) | 400 |

---

## 2. Route catalogue

All routes are App Router route handlers under `app/api/**/route.ts` (Node.js runtime; no `runtime` export). `maxDuration` is 30 s unless stated. Routes marked ✚ are additions to DESIGN §7 **(spec decision)**.

| # | Method & path | Purpose | Success | Emits |
|---|---|---|---|---|
| R1 | `POST /api/scenarios` | Create a draft scenario | 201 | — |
| R2 | `GET /api/scenarios` | Dashboard list | 200 | — |
| R3 | `GET /api/scenarios/:id` | Scenario hub data | 200 | — |
| R4 | `PATCH /api/scenarios/:id` | Edit title, description, question, template, settings | 200 | — |
| R5 | `DELETE /api/scenarios/:id` | Delete with cascade (DM §11) | 200 | — |
| R6 | `POST /api/scenarios/:id/seeds` | Add file(s), a URL or pasted text (`maxDuration = 60`) | 201 | — |
| R7 | `DELETE /api/seeds/:id` | Remove a seed | 200 | — |
| R8 | `POST /api/scenarios/:id/extract` | Start (re-)extraction | 202 | `scenario/extract.requested` |
| R9 | `GET /api/scenarios/:id/graph` | Knowledge graph for the force graph and table | 200 | — |
| R10 | `POST /api/scenarios/:id/worlds` | Build a new world (or regenerate / edited copy) | 201 | `world/build.requested` |
| R11 | `GET /api/worlds/:id` | World: spec, segments, stats, agents page | 200 | — |
| R12 | `PATCH /api/worlds/:id/spec` | Edit the spec and rebuild (in place or as a new world) | 202 / 201 | `world/build.requested` |
| R13 ✚ | `POST /api/worlds/:id/rebuild` | Retry a failed build / rebuild a run-less world | 202 | `world/build.requested` |
| R14 | `POST /api/run-groups` | Create a variant run group and start it | 201 | `run/start.requested` |
| R15 ✚ | `POST /api/run-groups/estimate` | Cost and time estimate for a draft run group | 200 | — |
| R16 | `GET /api/run-groups/:id` | Group status, replicas, median/band metrics | 200 / 304 | — |
| R17 | `POST /api/run-groups/:id/cancel` | Cancel all unfinished replicas | 200 | `run/cancel.requested` × n |
| R18 | `POST /api/run-groups/:id/resume` | Resume failed/cancelled replicas | 202 | `run/replica.requested` × n |
| R19 | `GET /api/runs/:id` | Replica status, progress, latest metrics, log tail | 200 / 304 | — |
| R20 | `GET /api/runs/:id/rounds` | Per-round metrics and narratives | 200 | — |
| R21 | `GET /api/runs/:id/posts` | Post browser / live feed / thread view | 200 | — |
| R33 ✚ | `GET /api/runs/:id/agent-states?round=final\|<n>` | Per-agent final state of a replica (addendum G11) | 200 | — |
| R22 | `POST /api/reports` | Write a report (single group or comparison) | 201 | `report/generate.requested` |
| R23 | `GET /api/reports/:id` | Report with sections, charts' series, audit | 200 / 304 | — |
| R24 | `GET /api/reports/:id/export?format=md\|csv&table=` | Markdown or CSV download | 200 | — |
| R25 ✚ | `POST /api/reports/:id/retry` | Retry failed sections or a failed report | 202 | `report/generate.requested` |
| R26 | `POST /api/interviews` | Single-agent chat turn, streamed (`maxDuration = 300`) | 200 (SSE) | — |
| R27 | `POST /api/interviews/panel` | Create and start a panel survey | 201 | `interview/panel.requested` |
| R28 | `GET /api/interviews/:id` | Chat transcript or panel progress/results | 200 / 304 | — |
| R29 ✚ | `POST /api/interviews/:id/retry` | Retry a failed panel | 202 | `interview/panel.requested` |
| R30 | `GET /api/health` | Database, jobs and provider health | 200 / 503 | — |
| R31 | `GET`, `POST`, `PUT /api/inngest` | Inngest serve endpoint (`maxDuration = 300`) | SDK | — |
| R32 ✚ | `POST /api/access`, `DELETE /api/access` | Access-gate sign-in / sign-out (§8) | 200 | — |

Pages read data in React Server Components through `features/*/queries.ts` (no HTTP hop); these routes exist for client polling, uploads, streaming, exports, jobs and scripts.

---

## 3. Routes in detail

Shared DTOs (`lib/engine/schemas/dto.ts`): `ScenarioDto`, `SeedDto`, `WorldDto`, `AgentSummaryDto`, `RunGroupDto`, `RunDto`, `PostDto`, `ReportDto`, `InterviewDto`, `JobEventDto`. DTOs are camelCase projections of the tables in DM §4; JSONB fields keep their DM §5 shapes; money is a JSON number (USD); times are ISO strings; simulated times are `simMinute` plus a display `simLabel` ("Day 3 · 09:40").

### R1 `POST /api/scenarios`
```ts
CreateScenarioBody = z.object({
  requestId: z.uuid().optional(),
  question: z.string().trim().min(20).max(300),
  template: ScenarioTemplateEnum,                      // DM §3
  title: z.string().trim().min(1).max(120).optional(), // default: question truncated to 80 chars
  description: z.string().max(2000).optional(),
  subjectHint: z.string().max(80).optional(),
  seed: z.int().min(0).max(2 ** 31 - 9).optional(),    // addendum G6: becomes scenarios.seed (default: crypto random below 2^31 - 8)
  settings: ScenarioSettingsPatchSchema.strict().optional() // unknown keys 400; merged with an undefined-dropping helper; no defaults; { ...scenarioTemplateDefaults(template), ...settings } (EN §3.3) must pass ScenarioSettingsSchema (DM §5)
})
```
Response 201 `{ scenario: ScenarioDto }` (200 with `replayed: true` on a repeated `requestId`). Side effects: row in `scenarios` (`draft`), job event `scenario.created`. Errors: `VALIDATION`.

```json
// request
{ "question": "How will the pickleball community react to our new foam paddle at $219?", "template": "launch_pricing" }
// response
{ "ok": true, "data": { "scenario": { "id": "0192f1c4-…", "title": "How will the pickleball community react to our new foam paddle…",
  "status": "draft", "template": "launch_pricing", "settings": { "populationSize": 80, "segmentSource": "seeds",
  "defaultReportTemplate": "launch_pricing_memo", "defaultPreset": "standard" },
  "knowledgeStale": false, "counts": { "seeds": 0, "worlds": 0, "runGroups": 0, "reports": 0, "interviews": 0 }, "costUsd": 0 } } }
```

### R2 `GET /api/scenarios?cursor&limit&status&template`
Response `{ items: ScenarioSummaryDto[]; nextCursor }`, ordered by `updated_at desc, id`. `ScenarioSummaryDto = { id, title, question, template, status, costUsd, totalCostUsd, runGroupCount, lastRunAt, worldStatus, updatedAt, lastRunGroup: { id, label, status, completedAt } | null, exampleKey }` (addendum G9: `totalCostUsd` = the scenario's ledger sum, same as `costUsd`; `runGroupCount` = run groups of the scenario; `lastRunAt` = latest `coalesce(completed_at, started_at, created_at)` over its run groups, null without any; `worldStatus` = status of the newest world, null before the first). Stats for a page come from one aggregate query.

### R3 `GET /api/scenarios/:id`
Response `{ scenario: ScenarioDto; seeds: SeedDto[]; worlds: WorldSummaryDto[]; runGroups: RunGroupSummaryDto[]; reports: ReportSummaryDto[]; interviews: InterviewSummaryDto[] }`. `ScenarioDto` includes `progress` (extraction chunks done/total) and `error`. `SeedDto = { id, kind, title, filename, sourceUrl, finalUrl, fetchedAt, byteSize, charCount, wordCount, parseWarnings, extractedAt, createdAt }` (never `content_text`; a 500-char `preview` is included).

### R4 `PATCH /api/scenarios/:id`
Body: any of `title`, `description`, `subjectHint`, `settings` (`ScenarioSettingsPatchSchema`: no defaults, merged over the stored settings as `{ ...stored, ...settings }`, so unsent fields keep their stored values; the result must pass `ScenarioSettingsSchema`) and — only while the scenario has no world — `question`, `template`. Response `{ scenario }`. Errors: `CONFLICT` (`reason: "locked_after_world"`) when question/template change after a world exists; `VALIDATION`.

### R5 `DELETE /api/scenarios/:id`
Response `{ deleted: { id: string; rows: Record<string, number> } }` (row counts per table, from a pre-delete count query). Errors: `CONFLICT` (`reason: "jobs_active"`) while any run is queued/running, a world is building, a report is generating or a panel is running (DM §11). Not idempotent by design: a second call returns `NOT_FOUND`.

### R6 `POST /api/scenarios/:id/seeds` (`maxDuration = 60`)
Three request shapes, selected by `content-type`:

| Content type | Body | Notes |
|---|---|---|
| `multipart/form-data` | one or more `file` parts; optional `title` (applies when a single file is sent) | size checked from `content-length` before reading and again per part while streaming |
| `application/json` | `{ url: string }` | fetched through `lib/ingest/url-fetch.ts` (limits §1.6); readable text via Readability + linkedom |
| `application/json` | `{ text: string; title?: string }` | `title` default: first 60 chars |

Processing is synchronous: detect type → parse (`lib/ingest/parse/*`) → normalise → hash → enforce `MAX_SEEDS` / `MAX_SEED_CHARS` → insert. Response 201 `{ seeds: SeedDto[]; rejected: { filename: string; error: { code; message } }[] }`; when every file is rejected the request fails with the first rejection's error. Side effects: `knowledge_stale = true` when the scenario is `ready`. Errors: `VALIDATION` (type, URL reasons, empty text), `LIMIT_EXCEEDED` (413 size, 422 count/characters), `CONFLICT` (`duplicate_seed`; or `reason: "ingesting"` while extraction runs — seeds cannot change mid-extraction **(spec decision)**).

```json
// request (JSON url form)
{ "url": "https://example.com/paddle-review" }
// response
{ "ok": true, "data": { "seeds": [ { "id": "0192f1c9-…", "kind": "url", "title": "Paddle review: foam cores in 2026",
  "sourceUrl": "https://example.com/paddle-review", "finalUrl": "https://example.com/paddle-review", "charCount": 18234,
  "wordCount": 3105, "parseWarnings": [], "preview": "Foam cores have…" } ], "rejected": [] } }
```

### R7 `DELETE /api/seeds/:id`
Response `{ deleted: string; knowledgeStale: boolean }`. Errors: `CONFLICT` (`ingesting`), `NOT_FOUND`.

### R8 `POST /api/scenarios/:id/extract`
Body `{}` (optional). Guard: scenario not `ingesting` (else 202 with `alreadyRunning: true`). Sets `status = ingesting`, `progress = { phase: "chunk", done: 0, total: 0 }`, emits `scenario/extract.requested` (event id `extract:<scenarioId>:<attempt>`, attempt = count of previous extractions + 1). Response 202 `{ scenario: { id, status }, alreadyRunning: boolean }`. Re-extraction is allowed while worlds exist (worlds keep their own spec).

### R9 `GET /api/scenarios/:id/graph?types&minSalience&limit`
`types` = comma list of `entity_type`; `limit` ≤ 2,000 (default 2,000). Response:
```ts
{ nodes: { id; name; type; salience; mentions; aliases: string[]; description; isSubject: boolean }[]; // isSubject (G10): name or an alias matches the newest world spec's subject (case-insensitive); false before a world
  links: { id; source: string; target: string; type: string; weight: number }[];   // only between returned nodes
  facts: { id; statement; entityIds: string[]; quote; seedDocumentId: string | null; confidence; salience }[]; // top 100 by salience
  stats: KnowledgeStats | null; stale: boolean; truncated: boolean }
```
Errors: `CONFLICT` (`reason: "not_extracted"`) when the scenario has never been extracted.

### R10 `POST /api/scenarios/:id/worlds`
```ts
CreateWorldBody = z.object({
  requestId: z.uuid().optional(),
  size: z.int().min(20).max(300).optional(),            // default from preset, else scenario.settings.populationSize
  preset: z.enum(["quick", "standard", "thorough"]).optional(), // size 40 / 80 / 150 (EN §6.2)
  seed: z.int().min(0).max(2 ** 31 - 1).optional(),     // default: scenario.seed for the first world, else random (crypto); stored, shown, editable
  segmentSource: z.enum(["seeds", "library", "user"]).optional(),  // default from settings
  libraryShares: LibrarySharesSchema.optional(),         // percent per used library segment: 4–8 entries of 2–60, sum 100
  userSegments: UserSegmentsSchema.optional(),           // 4–8 { name, share (whole percent 2–60), description }, sum 100
  fromWorldId: z.uuid().optional(),                      // regenerate or edited copy
  reuseSpec: z.boolean().optional(),                     // with fromWorldId: copy its spec (regenerate with a new seed)
  spec: PopulationSpecSchema.optional()                  // with fromWorldId: edited spec (validated and repaired, EN §3.2)
})
```
Guard: scenario `ready` (else `CONFLICT`, `reason: "scenario_not_ready"`). Creates `worlds` row (`queued`, name "World <letter> v<version> · seed <seed>"), emits `world/build.requested { scenarioId, worldId, reuseSpec }` (event id `world-build:<worldId>:1`). Response 201 `{ world: WorldDto }`.

### R11 `GET /api/worlds/:id?segment&tier&q&cursor&limit`
Response:
```ts
{ world: WorldDto;                  // id, scenarioId, name, status, seed, targetSize, specSource, parentWorldId, spec, stats, progress, modelIds, costUsd, error, builtAt
  segments: (Segment & { sampledCount: number })[];   // Segment = EN §3.1
  communities: { slug; name; description; topicTags; memberCount }[];
  agents: { items: AgentSummaryDto[]; nextCursor: string | null } }  // ordered by index; filters: segment id, activity or influence tier, name/handle search
AgentSummaryDto = { id; index; name; handle; segmentId; actorRole; activityTier; influenceTier;
  attributes: AgentAttributes; persona: PersonaProfile; baseline: AgentBaseline; promptTokens: number }
```
The rendered `system_prompt` is not returned (size); it is visible only through the persona drawer's "view prompt" call `GET /api/worlds/:id?agent=<agentId>&includePrompt=1` which returns `{ agent: AgentSummaryDto & { systemPrompt: string } }`.

### R12 `PATCH /api/worlds/:id/spec`
Body `{ spec: PopulationSpec }` (full spec). The spec is validated and repaired (EN §3.2); unrecoverable problems return `VALIDATION` with the repair log in `details`. If the world has **no** run groups: the spec is replaced (`spec_source = edited`), status → `queued`, emits `world/build.requested { reuseSpec: true }`, response **202** `{ world, mode: "rebuilt_in_place" }`. If it has run groups: a new world is created with the edited spec (`parent_world_id` = this world, same seed), response **201** `{ world: newWorld, mode: "new_world" }`; the original world is untouched (FR-WLD-12). Errors: `CONFLICT` while `building`.

### R13 ✚ `POST /api/worlds/:id/rebuild`
For `failed` worlds and `ready` worlds without run groups. Reuses the stored spec when present. Response 202 `{ world }`; `CONFLICT` (`reason: "has_run_groups" | "building"`).

### R14 `POST /api/run-groups`
```ts
RunEventInput = z.object({
  day: z.int().min(1).max(60), time: z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/), // simulated "Day d · HH:MM"
  authorKind: EventAuthorKindEnum, authorAgentId: z.uuid().optional(), authorLabel: z.string().max(60).optional(),
  platform: PlatformEnum, communitySlug: z.string().optional(),       // required for forum
  title: z.string().min(1).max(80), content: z.string().min(1).max(800),
  aboutSubject: z.boolean().default(true), sentiment: z.number().min(-1).max(1).optional(), // default by author kind (DM §4.12)
  variables: WorldVarsSchema.default({}),
  reachBoost: z.number().min(1).max(3).default(1.5), targetSegments: z.array(z.string()).max(8).default([])
})
CreateRunGroupBody = z.object({
  requestId: z.uuid().optional(),
  worldId: z.uuid(),
  variant: z.object({ label: z.string().trim().min(1).max(40), description: z.string().max(300).default(""),
                      variables: WorldVarsSchema.default({}) }),
  config: z.object({ schedule: ScheduleSpecSchema.optional(), replicas: z.int().min(1).max(7).optional(),
                     maxActivePerRound: z.int().min(5).max(120).optional(),
                     models: z.object({ agent: z.string(), analyst: z.string(), writer: z.string() }).partial().optional(),
                     maxCostUsd: z.number().positive().optional(),        // per replica, default MAX_REPLICA_COST_USD
                     maxGroupCostUsd: z.number().positive().optional(),   // default min(replicas·maxCostUsd, MAX_RUN_GROUP_COST_USD)
                     preset: z.enum(["quick", "standard", "thorough"]).optional() }).default({}),
  events: z.array(RunEventInput).max(24).optional(),   // omitted → template defaults (EN §3.3); [] → no events
  baseSeed: z.int().min(0).max(2 ** 31 - 8).optional(),// default: scenario.seed, so all variants of a scenario are paired (FR-EVT-06); override allowed
  autoReport: z.boolean().default(true),
  clonedFromId: z.uuid().optional()
})
```
**Presets** (EN §6.2): `quick` = 1 replica, `uniform-12h` × 8 rounds; `standard` (default) = 3 replicas, `launch-week` (16 rounds); `thorough` = 5 replicas, `launch-week-extended` (20 rounds). A preset fills `replicas` and `schedule` unless they are given explicitly (an explicit value that differs from the preset makes `config.preset = "custom"`; default preset `standard`); its population size (40 / 80 / 150) applies when the world is built (R10 `preset`), and a mismatch with the world's N only adds a warning. Custom schedules: 1–30 rounds of 1–48 h.
Validation beyond Zod: world `ready` (`CONFLICT`); event `simMinute = (day − 1)·1440 + hh·60 + mm` must fall inside the schedule window `[540, 540 + 60·Σhours)` (`VALIDATION`, `reason: "event_outside_schedule"`, message "Day 12 is outside Day 1–8"); forum events need a community of the world; `authorAgentId` must be a named actor of the world; `maxCostUsd ≤ MAX_REPLICA_COST_USD` and `maxGroupCostUsd ≤ MAX_RUN_GROUP_COST_USD` (422); estimate within `maxGroupCostUsd` (422); live provider configured unless `AI_PROVIDER=mock` (503 `UPSTREAM_AI`); queued+running runs + replicas ≤ `MAX_QUEUED_RUNS` (429).
Side effects (one transaction): `run_groups` row (`queued`), R `runs` rows (`queued`, seeds `baseSeed + i`, per-replica `config`), `run_events` rows (round resolved from the schedule), `estimate` computed (EN §16.3); then emits `run/start.requested { runGroupId }` (event id `run-start:<runGroupId>`). Response 201 `{ runGroup: RunGroupDto; runs: RunSummaryDto[]; estimate: CostEstimate }`.

```json
// request
{ "worldId": "0192f1d0-…", "variant": { "label": "$219", "variables": { "price": 219 } },
  "config": { "replicas": 3, "maxActivePerRound": 40, "maxCostUsd": 1.5 } }
// response
{ "ok": true, "data": { "runGroup": { "id": "0192f1d8-…", "label": "$219", "status": "queued", "baseSeed": 42, "replicas": 3,
  "config": { "schedule": { "kind": "preset", "preset": "launch-week" }, "replicas": 3, "maxActivePerRound": 40,
  "models": { "agent": "claude-haiku-5-5", "analyst": "claude-sonnet-5-5", "writer": "claude-sonnet-5-5" }, "maxCostUsd": 1.5, "maxGroupCostUsd": 4.5, "preset": "standard", "narrativeEvery": 4 } },
  "runs": [ { "id": "0192f1d8-…a1", "replicaIndex": 0, "seed": 42, "status": "queued" }, { "replicaIndex": 1, "seed": 43, "status": "queued" },
  { "replicaIndex": 2, "seed": 44, "status": "queued" } ],
  "estimate": { "agentCalls": 1350, "analystCalls": 12, "writerCalls": 14, "usd": { "perReplica": 0.23, "group": 0.69, "report": 0.45 }, "wallClockMinutes": 7 } } }
```

### R15 ✚ `POST /api/run-groups/estimate`
Body: `CreateRunGroupBody` without `requestId`, **or** the no-world form `{ agents: int (≥ 20, ≤ MAX_AGENTS), replicas?, schedule?, maxActivePerRound?, reportTemplate? }` for the wizard before a world exists (addendum G8; `estimateRunGroupForSize`, pure math). Pure computation (EN §16.3), no writes. Response `{ estimate: CostEstimate; warnings: string[] }` (e.g. "replicas below 3 make bands unreliable"). An estimate above the group cap is a warning here and a 422 in R14 (PD-26). Used by the replica slider (debounced 300 ms).

### R16 `GET /api/run-groups/:id`
Response `{ runGroup: RunGroupDto; runs: RunSummaryDto[]; events: RunEventDto[]; aggregate: GroupAggregate | null; reports: ReportSummaryDto[]; rounds: { round; startMinute; hours }[]; segments: { id; name; colorSlot }[] }`. `rounds` is the schedule expanded into round windows (`expandSchedule`); `segments` are the world's segments with colour slots 1–8 by descending share, so colours match across the run and report pages. `RunSummaryDto = { id, replicaIndex, seed, status, partialReason, currentRound, totalRounds, progress: RunProgress, costUsd }`. For a running group `aggregate` is computed on read from settled rounds of all replicas (EN §15; no cache: the ETag is computed first and unchanged polls end at 304, PD-17); for a terminal group it is the stored `run_groups.aggregate`. `ETag` supported: it combines the newest `updatedAt` of the group, its replicas and its reports, the replica `progress.version` sum plus the report count, and the latest job-event seq of the group and its replicas, so a new report or log line returns 200.

### R17 `POST /api/run-groups/:id/cancel`
Optimistic cancel: in one transaction sets `cancel_requested = true` on every `queued`/`running` run and marks each of them `cancelled` at once (then `recomputeGroupStatus`); emits `run/cancel.requested { runId, runGroupId }` for each dispatched run (event id `run-cancel:<runId>`) so Inngest `cancelOn` stops scheduling further steps. A step already in flight finishes harmlessly and every step also checks the flag at its boundary (§6.2); replicas keep their partial data. Response 200 `{ runGroup: { id, status }, cancelled: number }`. Idempotent.

### R18 `POST /api/run-groups/:id/resume`
For each run in `failed` or `cancelled`: clear `cancel_requested`, `error`, `dispatched_at`; status → `queued`; then call the dispatcher (§6.4). The run restarts at `current_round + 1` (EN §1.3 rule 8 guarantees identical results in mock mode). Response 202 `{ runGroup, resumed: string[] }`; `CONFLICT` (`reason: "nothing_to_resume"`).

### R19 `GET /api/runs/:id?logsAfter&logLimit`
Response:
```ts
{ run: RunDto;            // id, runGroupId, replicaIndex, seed, status, partialReason, config, worldVars, currentRound, totalRounds,
                          // cancelRequested, progress: RunProgress, costUsd, llmCallCount, digest, error, startedAt, completedAt
  latestRound: { round: number; simLabel: string; metrics: RoundMetrics } | null;
  logs: { items: JobEventDto[]; lastSeq: number } }   // events with seq > logsAfter (default 0), ascending, logLimit ≤ 200 (default 100)
```

### R20 `GET /api/runs/:id/rounds?from&to&segments`
Response `{ rounds: { round; simStartMinute; simLabel; hours; status; activeCount; llmCalls; costUsd; metrics: RoundMetrics | null }[]; narratives: NarrativeDto[] }`. `segments=0` strips `metrics.bySegment` to shrink the payload.

### R21 `GET /api/runs/:id/posts?round&platform&segment&community&threadId&afterSeq&cursor&limit&order`
- Browser mode (default): filters combine with AND; order `seq desc` (or `asc`); cursor pagination; `round=0` returns the replica's own seed posts (the per-run copies made at run init, DM §4.13).
- Live mode: `afterSeq=n` returns posts with `seq > n` ascending (≤ 100) — the "↑ 12 new posts" pill.
- Thread mode: `threadId=<rootPostId>` returns the root followed by every reply in `seq asc`.

```ts
PostDto = { id; seq; round; simMinute; simLabel; platform; kind; communitySlug: string | null; title?: string;   // forum thread roots only (addendum G12)
  author: { agentId: string; name: string; handle: string; segmentId: string | null; actorRole: string | null; influenceTier: string } | { label: string };
  parentPostId: string | null; rootPostId: string | null; quotedPostId: string | null;
  quoted: { id; seq; handle; excerpt } | null;             // ≤ 140 chars of the quoted/reposted post
  content; sentiment; topics: string[]; mentionsSubject: boolean; brandMentions: string[];
  counts: { likes; replies; reposts; quotes; exposures }; engagement: number; runEventId: string | null }
```

### R33 ✚ `GET /api/runs/:id/agent-states?round=final|<n>&cursor&limit`
Response `Page<{ agentId; segmentId; awareness; sentiment; intent; stanceText }>` ordered by agent index (cursor on `[index, agentId]`). `final` is the replica's newest settled round; a number selects that round (0 = baseline). 400 for any other `round`. Addendum G11.

### R22 `POST /api/reports`
```ts
CreateReportBody = z.object({
  requestId: z.uuid().optional(),
  runGroupIds: z.array(z.uuid()).min(1).max(4),   // first = baseline; others become variants B–D
  template: ReportTemplateEnum.optional(),        // default: scenario.settings.defaultReportTemplate
  title: z.string().max(160).optional()
})
```
Guards: all groups in one scenario (`VALIDATION`), each `completed` or `completed_partial` with ≥ 1 usable replica (`CONFLICT`, `reason: "group_not_finished"`); `calibration_review` → `VALIDATION` (`reason: "template_not_available"`, Later); `price_sensitivity` needs a completed PSM or Gabor-Granger panel on the baseline group (`CONFLICT`, `reason: "panel_required"`). Side effects: `reports` row (`queued`, sections pre-created with `status: "pending"` from the template, EN §17.2), emits `report/generate.requested { reportId }` (event id `report:<reportId>:1`). Response 201 `{ report: ReportSummaryDto }` (`{ id, template, status, title, runGroupIds, createdAt }`).

### R23 `GET /api/reports/:id`
Response `{ report: ReportDto; series: ChartSources; citedPosts: CitedPostDto[]; segments: { id; name; colorSlot }[] }` where `ReportDto = { id, scenarioId, runGroupIds, template, status, title, verdict, bottomLine, sections: ReportSection[], predictions: Prediction[], audit: ReportAudit | null, isMock, costUsd, error, createdAt, completedAt }` (EN §17). `series` carries **every** table a `ChartSpec` may reference, built from the evidence pack with the engine's `buildChartTables` (addendum G14), in the shape of `ChartSourcesDto` (`features/reports/chart-sources.ts`): `series` (the pack's metric series by full key), `lifts` (the pack's lift rows), `hist` (`hist:<letter>:<scale>` to per-round five-bin distribution rows), `sov` (`sov:<letter>` to `{ subject, shares }`), `psm` and `gg` (keyed `psm:<panel ref>` and `psm:<panel ref>:<curve>`, `gg:<panel ref>` and `gg:<panel ref>:demand|revenue`), so a report renders with no further request. `citedPosts` holds every post referenced by a section's `evidence` as a `PostDto` plus `runId` and `replicaIndex` (addendum G2); `segments` are the baseline world's segments with colour slots. The full evidence pack and the cached Markdown are not returned. Sections appear as they finish (poll while `generating`).

### R24 `GET /api/reports/:id/export?format=md|csv&table=<id>`
200 `text/markdown; charset=utf-8`, `content-disposition: attachment; filename="<question-slug-48>-<report-id-8>.md"`. Body format: EN §17.9. `format=csv&table=<id>` returns `text/csv; charset=utf-8` (RFC 4180, header row, UTF-8 BOM for spreadsheet apps, raw numbers; text cells that start with `= + - @` TAB or CR get a leading apostrophe unless they are signed numbers, the same guard as the browser export in `components/shared/table-format.ts`) for `table` ∈ `predictions`, `segments` (segment × variant finals with bands), `lifts`, `risks`, `recommendations`, `panel-summary:<interviewId>`, `panel-responses:<interviewId>` (one row per agent × question with text and mapped value); unknown table → `VALIDATION`. Any other `format` → `VALIDATION`; report `queued`/`generating` → `CONFLICT`. The rendered Markdown is cached in `reports.markdown`.

### R25 ✚ `POST /api/reports/:id/retry`
Body `{ sectionIds?: string[] }`. `partial` report: retries the failed (or listed) sections, keeping finished ones (FR-RPT-13). `failed` report: regenerates from the evidence pack. Emits `report/generate.requested { reportId, sectionIds }` (event id `report:<reportId>:<attempt>`). Response 202 `{ report: ReportSummaryDto }`; `CONFLICT` while `generating`, and `CONFLICT` (`reason: "nothing_to_retry"`) when no section failed and none was listed.

### R27 `POST /api/interviews/panel`
```ts
CreatePanelBody = z.object({
  requestId: z.uuid().optional(),
  runGroupId: z.uuid(), replicaIndex: z.int().min(0).max(6).default(0), // replica to interview (needs current_round ≥ 1)
  title: z.string().max(120).optional(),
  selection: z.discriminatedUnion("mode", [
    z.object({ mode: z.literal("all") }),
    z.object({ mode: z.literal("quota"), perSegment: z.record(z.string(), z.int().min(0).max(300)) }),
    z.object({ mode: z.literal("random"), k: z.int().min(1).max(300) }),
    z.object({ mode: z.literal("agents"), agentIds: z.array(z.uuid()).min(1).max(300) }) ]),
  questions: z.array(PanelQuestionSchema).min(1).max(20)   // EN §18.2
})
```
`dryRun?: boolean`: with `true` the command validates, resolves the selection and returns `200 { estimate: { calls, usd } }` only, creating nothing (addendum G4; `estimatePanelCost`). Agents are resolved deterministically (quota/random draws use the run seed, EN §18.3; the command takes `nextPanelOrdinal` then calls `resolvePanelAgents({ runId, selection, ordinal })`, stores `seed_ordinal` with the row and retries when two panels race for the same ordinal on `interviews_panel_ordinal_uq`); named actors are excluded unless listed explicitly. The wire `quota.perSegment` map is applied on top of the engine's uniform quota (the first N agents of each segment's seeded draw), and such a panel stores its resolved agents as an `agents` selection. Side effects: `interviews` row (`kind = panel`, `queued`, `agent_ids` resolved), emits `interview/panel.requested { interviewId }` (event id `panel:<interviewId>:1`). Response 201 `{ interview: InterviewSummaryDto; estimate: { calls: number; usd: number } }`.

### R28 `GET /api/interviews/:id?include=answers`
Response `{ interview: InterviewDto }`: chat → `{ kind: "chat", agent: AgentSummaryDto, transcript: ChatTurn[], status }`; panel → `{ kind: "panel", panel: PanelDefinition, progress: { answered, total }, results: PanelResults | null, status }` plus `answers` (all `PanelAnswerRecord`s) only when `include=answers` (CSV export, FR-EXP-03).

### R29 ✚ `POST /api/interviews/:id/retry`
Failed panel → `queued`, re-emits `interview/panel.requested` (event id `panel:<id>:<attempt>`); answered agents are skipped. 202 `{ interview }`; `CONFLICT` otherwise.

---

## 4. Streaming, health, Inngest and access routes

### 4.1 R26 `POST /api/interviews` — single-agent chat (streamed)
**Protocol (decision):** the AI SDK 7 **UI message stream** over Server-Sent Events, produced with `createUIMessageStreamResponse({ stream: toUIMessageStream({ stream: result.stream }) })` from a `streamText` call, and consumed in the browser by `useChat` from `@ai-sdk/react`. Chosen over a hand-rolled `text/event-stream` because the SDK owns framing, deltas, abort and error parts on both ends.

Request (the client's `useChat` transport uses `prepareSendMessagesRequest` to send only the new message):
```ts
ChatTurnBody = z.object({
  interviewId: z.uuid().optional(),     // omitted on the first message → creates the interview (status "active")
  runGroupId: z.uuid(), replicaIndex: z.int().min(0).max(6).default(0),   // the replica interviewed (default replica 0)
  agentId: z.uuid(),                    // must belong to the group's world; narrator events are not agents
  message: z.string().trim().min(1).max(2000)
})
```
Before streaming (JSON envelope errors): `VALIDATION`; `NOT_FOUND`; `CONFLICT` (`reason: "run_not_started"` when `current_round = 0`, or `interview_mismatch` when `interviewId` belongs to another agent/run); `LIMIT_EXCEEDED` (40 user turns); `UPSTREAM_AI` 503 (`provider_not_configured`).
Response 200: `content-type: text/event-stream`, headers set by the SDK helper plus `x-pws-interview-id: <uuid>` (the id returned by the engine's `answerInterview`). The body is the UI-message part sequence the engine's chat streamer writes (`text-start`, `text-delta`…, `text-end`, then `[DONE]`; no `start`/`finish` envelope parts). The route passes `request.signal` to the engine, so a closed connection aborts the model call; a mid-stream failure is an `error` part with the generic `CHAT_ERROR_TEXT`. Mid-stream provider failure → an `error` part with a generic `errorText` ("The agent could not answer. Try again."); the transcript stores the user turn and an agent turn with `text: ""` and an error marker.
Side effects: the user turn is appended before the model call; the agent turn (full text) is appended in the stream's `onEnd` callback together with its `llm_calls` row (`purpose = interview_chat`, `step_id = "route:/api/interviews"`). Prompt assembly: EN §18.1. `maxDuration = 300`; `maxOutputTokens = 800`. Interviews (chat and panel) are read-only with respect to the simulation: they read the persona, the final `agent_states` row and memory, and never write `agent_states`, `posts` or other run tables. The UI lives at `/runs/[groupId]/interview`.

### 4.2 R30 `GET /api/health`
No access gate, no paid model call, no cache. `?include=spend` adds `spend: { todayUsd, monthUsd, totalUsd }` (UTC day and month, summed from `llm_calls`, addendum G1) for callers with access. Checks run in parallel with a 2 s timeout each.
```ts
HealthReport = {
  status: "ok" | "degraded" | "down";        // worst of the components below
  app: { name: "Parallel World Simulator"; version: string; commit: string | null };
  db: { status; driver: "postgres" | "pglite"; latencyMs: number | null;
        migrations: { applied: number; latest: string | null; pending: number } };   // pending > 0 → degraded
  jobs: { status; driver: "inngest" | "inline"; mode: "cloud" | "dev" | null;
          eventKeyConfigured: boolean; signingKeyConfigured: boolean };            // cloud without keys → down
  ai: { status; provider: "anthropic" | "openai" | "openrouter" | "mock";
        models: { agent: string; analyst: string; writer: string }; keyConfigured: boolean;
        lastSuccessAt: string | null; lastErrorAt: string | null };               // from llm_calls; key missing → down; last error newer than last success → degraded
  access: { gated: boolean }; mock: boolean; time: string };
```
HTTP 200 `{ ok: true, data: HealthReport }` when no component is `down`; otherwise HTTP 503 `{ ok: false, error: { code: "UPSTREAM_DB" | "UPSTREAM_AI" | "INTERNAL", message, details: HealthReport } }` (code of the first down component in the order db, ai, jobs). Secrets are reported only as booleans.

### 4.3 R31 `/api/inngest`
`app/api/inngest/route.ts` exports `const { GET, POST, PUT } = serve({ client: inngest, functions })` from `inngest/next` and `export const maxDuration = 300`. GET = introspection (Dev Server UI), PUT = app sync/registration, POST = step execution. In production the SDK verifies every request with `INNGEST_SIGNING_KEY` (unsigned requests are rejected, FR-ACC-05); the access gate excludes this path. The route is always served; with `JOB_DRIVER=inline` no events reach Inngest, so it stays idle. Local development: `npx inngest-cli@latest dev` plus `INNGEST_DEV=1 pnpm dev`.

### 4.4 R32 ✚ `/api/access`
`POST` body `{ code: string (1–200), next?: string }` → 200 `{ next: string }` + `Set-Cookie` (§8) on a match; 401 `UNAUTHORIZED` ("That code didn't work.") otherwise, with no cookie and no hint. `DELETE` clears the cookie → 200 `{ signedOut: true }`. When `ACCESS_CODE` is unset both return `NOT_FOUND`.

---

## 5. Progress and live-log contracts

### 5.1 `runs.progress` — `RunProgressSchema` (`lib/engine/schemas/progress.ts`)
Written by `lib/jobs/progress.ts` at the start and end of every step (one `update runs set progress = …` per write).

```ts
RunProgress = {
  version: number;                // +1 on every write (ETag component)
  phase: "queued" | "init" | "events" | "turns" | "settle" | "narratives" | "finalize" | "done" | "cancelled" | "failed";
  round: number; totalRounds: number;        // round being processed (0 before init)
  batch: number; totalBatches: number;       // within the round (0 outside "turns")
  stepsDone: number; stepsPlanned: number;   // whole replica; planned is re-estimated after each settle (EN §16.5)
  simLabel: string;                          // "Day 3 · 09:00" (start of the current round)
  activeAgents: number;                      // LLM-active agents this round
  llmCalls: number; costSoFarUsd: number; projectedCostUsd: number;
  etaSeconds: number | null;                 // mean step duration so far × (stepsPlanned − stepsDone); null before 2 steps
  lastStepMs: number | null;
  startedAt: string | null; updatedAt: string;
  message: string;                           // "Round 7 of 16 · agents 21–40" (UI header)
}
```
Worlds, scenarios (extraction), reports and panels use the smaller `JobProgress` (DM §5) with phases: extraction `chunk | extract | merge | finalize`; world `population-spec | agents | social-graph | seed-posts | finalize`; report `evidence-pack | sections | summary | assemble`; panel `answers | aggregate`.

### 5.2 `job_events` — the UI live log
DTO returned by R19 and the hub log drawers: `JobEventDto = { seq: number; at: string; level: "debug" | "info" | "warn" | "error"; code: string; message: string; stepId: string | null; data: Record<string, unknown> }`. `debug` events are written only when `LOG_LEVEL=debug`; the UI filters by level. Codes (stable strings; add, never rename):

| Code | Level | `data` |
|---|---|---|
| `<aggregate>.status` (`scenario`, `world`, `run_group`, `run`, `report`, `interview`) | info | `{ from, to, reason? }` |
| `step.started` / `step.completed` | debug / info | `{ ms?, llmCalls?, costUsd? }` |
| `step.retry` | warn | `{ attempt, error }` |
| `llm.backoff` | warn | `{ attempt, retryAfterMs, status: 429 \| 529 }` |
| `llm.schema_repair` / `llm.fallback` | warn | `{ purpose, agentIndex?, issues: string[] }` (Zod issue paths and messages only, never the reply's text: record keys the reply chose appear as `*`; each line ≤ 300 characters) |
| `llm.ledger_write_failed` | warn | `{ costUsd, model, attempt, errorMessage }` (a paid attempt whose `llm_calls` row could not be written even after one retry; its cost is still charged, DATA_MODEL §4.21) |
| `turn.actions_dropped` | info | `{ agentIndex, dropped: { type, reason }[] }` |
| `event.applied` | info | `{ ordinal, title, variables }` |
| `cost.cap_reached` | warn | `{ costSoFarUsd, projectedBatchUsd, capUsd }` |
| `budget.step_guard` | warn | `{ stepsPlanned, limit: 900 }` |
| `kg.truncated` / `spec.repaired` / `persona.attribute_mismatch` / `graph.isolates_repaired` | warn / warn / warn / info | counts and ids |
| `narratives.ids_removed` / `report.citation_dropped` / `report.chart_dropped` | warn | `{ ids or refs }` |
| `report.section_written` / `report.section_failed` | info / warn | `{ sectionId, attempt, ms }` / `{ sectionId, attempt, code }` (the audit reads `ms` and per-attempt chart drops from these) |
| `report.summary_written` | info | `{ clamped, verdict }` (the latest one sets the audit's `verdict.clamped`) |
| `report.verdict_clamped` | warn | `{ rule, requested, final }` (a writer verdict move that was uncited or more than one step) |
| `error` | error | `{ step, attempt, message }` (message sanitised: an AppError's own message, "Invalid job input." for a schema failure, otherwise a generic message; at most 500 characters; the original error goes to the server log as `job failed`, and `step.retry`'s `error` follows the same rule) |

---

## 6. Jobs: Inngest events and functions

### 6.1 Events

Event payload schemas live in `lib/jobs/events.ts` (`eventType()` + Zod in Inngest v4). Every event is enqueued through the job driver interface `JobDriver.enqueue({ id, name, data })` (ARCHITECTURE §7.2); `id` is the dedupe key shown.

| Event | Payload | Event `id` | Produced by | Consumed by |
|---|---|---|---|---|
| `scenario/extract.requested` | `{ scenarioId: uuid }` | `extract:<scenarioId>:<attempt>` | `startExtraction` (R8, wizard) | `extractKnowledge` |
| `world/build.requested` | `{ scenarioId: uuid; worldId: uuid; reuseSpec: boolean }` | `world-build:<worldId>:<attempt>` | `createWorld`, `updateWorldSpec`, `rebuildWorld` (R10, R12, R13) | `buildWorld` |
| `run/start.requested` | `{ runGroupId: uuid }` | `run-start:<runGroupId>` | `createRunGroup` (R14) | `startRunGroup` |
| `run/start.requested` (follow-up) | `{ runGroupId: uuid }` | `run-followup:<runId>:<dispatchCount>` | `runSimulation` after `finalize` or in `onFailure` (D55) | `startRunGroup` |
| `run/replica.requested` | `{ runGroupId: uuid; runId: uuid; resume: boolean; dispatchCount?: int ≥ 1 }` | `run-replica:<runId>:<dispatchCount>` | dispatcher (§6.4; always sets `dispatchCount`) | `runSimulation` (the dispatch fence: every run step and `onFailure` compare it with `runs.dispatch_count`, so a job of an earlier dispatch stops at its next gate after a resume and never fails the newer dispatch; absent → the count `init` read) |
| `run/cancel.requested` | `{ runGroupId: uuid; runId: uuid }` | `run-cancel:<runId>:<dispatchCount>` (one per dispatch, so a cancel after a resume is not deduplicated) | `cancelRunGroup` (R17) | `cancelOn` of `runSimulation` |
| `report/generate.requested` | `{ reportId: uuid; sectionIds?: string[] }` | `report:<reportId>:<attempt>` | `createReport`, auto-report (DM §8.3), `retryReport` | `generateReport` |
| `interview/panel.requested` | `{ interviewId: uuid }` | `panel:<interviewId>:<attempt>` | `createPanel`, `retryPanel` | `runPanel` |

### 6.2 Functions and flow control

Client (`lib/jobs/inngest.ts`): `new Inngest({ id: "parallel-world-simulator", checkpointing: { maxRuntime: "150s" } })` — `maxDuration` 300 − 120 s step budget − 30 s margin, derived in `lib/config/limits.ts` (a running step continues past `maxRuntime`). Triggers are declared inside the options object (v4). Local mode requires `INNGEST_DEV=1`.

| Function id (`lib/jobs/functions/`) | Trigger | Concurrency | Cancel on | Retries | Steps (in order) |
|---|---|---|---|---|---|
| `extract-knowledge` | `scenario/extract.requested` | `{ limit: 1, key: "event.data.scenarioId" }` | — | 3 | `chunk` → `extract-batch-{i}` (≤ 8 chunks per step; batch steps run in parallel via `Promise.all` over `step.run`) → `merge-entities` → `finalize` |
| `build-world` | `world/build.requested` | `{ limit: 1, key: "event.data.worldId" }` | — | 3 | `population-spec` (skipped work when `reuseSpec`) → `agents-batch-{i}` (≤ 50 agents = ≤ 5 persona calls; parallel) → `social-graph` → `seed-posts` → `finalize` |
| `start-run-group` | `run/start.requested` | `{ limit: 1, key: "event.data.runGroupId" }` | — | 3 | `dispatch` |
| `run-simulation` | `run/replica.requested` | `[{ limit: MAX_CONCURRENT_RUNS }, { limit: 1, key: "event.data.runId" }]` | `cancelOn: [{ event: "run/cancel.requested", if: "async.data.runId == event.data.runId" }]` | 3 | `init` → per round r: `round-{r}-events` → `round-{r}-batch-{b}` (b = 1..B) → `round-{r}-settle` → (`round-{r}-narratives` when r % 4 = 0 or r = last; never after a stop) → `finalize`, then the follow-ups (`step.sendEvent("follow-ups")`: the auto-report's `report/generate.requested` when finalize returned a `reportId`, and `run/start.requested` with id `run-followup:<runId>:<dispatchCount>`, D55). A batch's cost-cap stop still settles the round (`batchStop`); a cancel or step-budget stop goes straight to `finalize`; cancellation is a return value of the step callbacks (`stop: "cancelled"`), never a thrown error |
| `generate-report` | `report/generate.requested` | `[{ limit: 2 }, { limit: 1, key: "event.data.reportId" }]` | — | 3 | `evidence-pack` (rebuilt for a fresh request; reused when `sectionIds` names a retry) → `section-{sectionId}` of the template's first wave (parallel), then of its written-last wave (parallel), only the named ones on a retry → `summary-and-predictions` → `assemble`. A section's `UpstreamAiError` fails only that section (report `partial`) |
| `run-panel` | `interview/panel.requested` | `[{ limit: 2 }, { limit: 1, key: "event.data.interviewId" }]` | — | 3 | `batch-{i}` (≤ 20 agents; answers then mapping; sequential, each reads and rewrites `answers`) → `aggregate` |

- **Retry policy**: Inngest retries each failed step 3 times with its exponential backoff; every failed attempt that Inngest will retry writes a `step.retry` warning (`attempt` = the attempt about to run, `error` = the failure's message, sanitised as in §5.2) and logs the original error server-side at warn (`job step retry`, `{ step, attempt, err }`, `attempt` = the attempt that failed, Zod issues as paths only). Validation-type errors (missing rows, invalid state) and invalid event payloads throw `NonRetriableError`, so they are never retried. After the last attempt the **driver layer** logs the original error once (`job failed`) and writes exactly one `error` job event per failed job (`{ step, attempt, message }`; `step` is the failed step's id, or `null` when the job failed outside a step or Inngest itself failed the run) and then calls the definition's `onFailure`, which sets the aggregate `failed` with `ErrorInfo` and never writes the `error` event itself; for runs it also calls `recomputeGroupStatus` and the dispatcher. Under Inngest the failure handler does this in two memoized steps, `error-event` then `on-failure`, so a handler re-run after `onFailure` threw never writes a second event. A definition's `onFailure` must itself be idempotent: the SDK retries a failure handler that threw (once), and memoization covers only the completed `error-event` step, so `on-failure` can run twice (marking an aggregate `failed` that already is, recomputing and dispatching again must all be harmless). A failure handler never throws on an invalid payload: it logs the failure and writes the `error` event only when the payload still names its subject.
- **Cancel** (optimistic): `cancelRunGroup` immediately marks every unfinished replica `cancelled` and sets `cancel_requested`; `cancelOn` stops scheduling further steps; independently, every step checks the flag at its boundary with `assertNotCancelled(db, runId)` (`lib/jobs/progress.ts`; reads only the run header, `runs.findHeader`: id, status, `cancel_requested`) so the inline driver behaves identically. A step already in flight finishes harmlessly (progress writes require status `running`).
- **Free plan note**: Inngest's free plan executes 5 steps concurrently account-wide; steps of one run are strictly sequential, so parallelism comes from replicas (≤ `MAX_CONCURRENT_RUNS` = 3) and from in-step model concurrency (≤ 16 calls).

### 6.3 Step naming and budgets

- Names: lowercase, hyphenated, numbers zero-padded to 2 digits: `round-07-events`, `round-07-batch-02`, `round-07-settle`, `round-08-narratives`, `extract-batch-03`, `agents-batch-04`, `section-verdict`, `batch-01`. Names are identical under both drivers (FR-MOCK-05) and are recorded in `llm_calls.step_id` and `job_events.step_id`.
- Work per step: ≤ 120 s planned, ≤ 25 model calls, ≤ 16 concurrent calls; a turns batch holds ≤ 20 LLM-active agents (plus ≤ 5 memory-summary refreshes; extra refreshes defer to the agent's next active turn).
- Step outputs are tiny (`{ ok: true, counts }`, < 4 KB): results are written to the database inside the step and the next step re-reads them. Nothing large crosses the step boundary (Inngest limits: 4 MiB per step output, 32 MiB run state, 1,000 steps per run).
- **Step count per replica** = `2 + Σ_r (2 + B_r) + K`, with `B_r = ceil(active_r / 20) ≤ ceil(maxActivePerRound / 20)` and `K = ceil(R / 4)` narrative steps. Maximum at R = 30, maxActive = 120: `2 + 30 · (2 + 6) + 8 = 250` — well under 1,000. Default (R = 16, ~20 active): ≈ 2 + 16 · 3.3 + 4 ≈ 60. `run-simulation` refuses to plan beyond 900 steps (`budget.step_guard`, run ends `completed_partial`, `step_budget`). A resumed replica is a new Inngest run, so its count restarts.
- Other functions stay tiny: extraction ≤ 3 + ceil(chunks/8) (≈ 7 at the 300,000-character cap), world ≤ 4 + ceil(N/50) (≤ 10), report ≤ 3 + sections (≤ 16), panel ≤ 1 + ceil(agents/20) (≤ 16).

### 6.4 Dispatcher (concurrent-run gate) **(spec decision)**
Inngest concurrency limits executing **steps**, so on its own it would let every replica start and interleave. To make "at most `MAX_CONCURRENT_RUNS` replicas running; the rest show queued" true under both drivers, `dispatchQueuedRuns(driver, { db?, maxConcurrentRuns? })` (in `lib/jobs/dispatch.ts`; `db` defaults to the process-wide database, `maxConcurrentRuns` to `MAX_CONCURRENT_RUNS`; returns the newly dispatched run ids) runs in step `dispatch` of `start-run-group` and after every terminal run transition and resume, after the transaction that made the transition (a replica's follow-up after `finalize` and its `onFailure` send that `run/start.requested`; `cancelGroupJobs` and `resumeGroupJobs` in `lib/jobs/control.ts` call it after `cancelRunGroup` (which first sends `run/cancel.requested` for every `signalRunIds` entry) and after `resumeRunGroup`):
1. In one transaction: `active = count(runs where status = 'running' or (status = 'queued' and dispatched_at is not null))`; `slots = MAX_CONCURRENT_RUNS − active`.
2. If `slots > 0`: `update runs set dispatched_at = now() where id in (select id from runs where status = 'queued' and dispatched_at is null and cancel_requested = false order by created_at, replica_index limit :slots for update skip locked) returning id, run_group_id`.
3. After commit, enqueue `run/replica.requested` for every replica dispatched but not yet started: the newly claimed ones and any whose earlier send failed (the deterministic event id makes the repeat harmless).

The function-level Inngest concurrency (`limit: MAX_CONCURRENT_RUNS`) remains as defence in depth.

### 6.5 Inline driver (`JOB_DRIVER=inline`, `lib/jobs/drivers/inline.ts`)
Implements the same `JobDriver` interface: `enqueue(event)` appends to an in-process FIFO queue (deduped by event `id`); one worker drains it, executing each function's steps sequentially with the same step names, the same `assertNotCancelled` checks and a `step.run` shim that writes `step.*` job events. There are no retries beyond a single attempt (a failure, including one from the engine factory, is logged once, writes the job's single `error` event with `attempt: 1` and goes straight to `onFailure`), and concurrency is 1, so runs are fully deterministic. A scheduler that throws (`after()` outside a request scope) leaves no worker behind: `enqueue` takes back the events it added (nothing runs later for rows the command marked failed, and a retry or the dispatcher's re-announce with the same id is not deduplicated away) and rejects with 503 `INTERNAL` (`reason: "job_enqueue_failed"`, the scheduler's error as `cause`, logged once by the caller); `drain()` makes at most one schedule attempt per pass and rejects with the same error, so it can never spin. Tests call `await inlineDriver.drain()` to wait for the queue to empty. Used for tests, CI, demos and zero-setup local development.

---

## 7. Server actions and commands

### 7.1 Which mechanism, and why
| Operation kind | Mechanism | Reason |
|---|---|---|
| Form-driven mutations (create, edit, start, cancel, resume, retry) | **Server actions** in `features/<area>/actions.ts` (`"use server"`) | Progressive enhancement, typed inputs, no hand-written fetch code, built-in pending states |
| Polling reads (status, progress, logs, posts) | **Route handlers** (GET) | Client components poll with ETag/304; actions are POST-only and uncachable |
| File uploads | **Route handler** R6 | Multipart streaming with byte caps checked before buffering (4 MB) |
| Chat | **Route handler** R26 | SSE streaming through the AI SDK UI message stream |
| Inngest, health, export, access | **Route handlers** | Called by machines, crawlers or downloads, not forms |

Every action re-checks the access cookie through `runAction` when `ACCESS_CODE` is set (UNAUTHORIZED envelope otherwise), because a server action is a POST endpoint outside the `/api/*` gate.

Both mechanisms call the same **commands** (`features/<area>/commands.ts`, server-only): Zod parse → guards → repository writes → job event → `JobDriver.enqueue`. So the HTTP API stays complete for scripts and tests, and behaviour never diverges. Actions return `ApiResult<T>` (same envelope) and call `revalidatePath()` for the affected route.

### 7.2 Action list (signatures)
| Feature module | Actions |
|---|---|
| `features/scenarios` | `createScenarioAction(input: CreateScenarioBody): Promise<ApiResult<{ scenario: ScenarioDto }>>` · `updateScenarioAction(id: string, patch: UpdateScenarioBody)` · `deleteScenarioAction(id: string)` · `loadExamplesAction(): Promise<ApiResult<{ scenarioIds: string[]; created: number }>>` (idempotent by `example_key`) · `tryExampleAction(exampleKey: ExampleKey, opts: { confirmLiveCost?: boolean })` (composed in `app/actions/examples.ts` + `app/actions/example-pipeline.ts`: loads the example and starts its extraction, then, after the response (`after()`), builds a `quick` world and starts the baseline variant as a `quick` run group via `exampleRunGroups` (the other variants are added from the run page); each stage is skipped when done, so calling again resumes a stopped pipeline; outside a request scope (tests, scripts) the stages run before returning and `stage` (`extracting` | `building_world` | `running`) names how far a 240 s wait got; with a live provider requires `confirmLiveCost`) · `resetExampleAction(exampleKey: ExampleKey)` |
| `features/seeds` | `addTextSeedAction(scenarioId: string, input: { text: string; title?: string })` · `addUrlSeedAction(scenarioId: string, input: { url: string })` · `deleteSeedAction(seedId: string)` (files go through R6) |
| `features/knowledge` | `startExtractionAction(scenarioId: string): Promise<ApiResult<{ alreadyRunning: boolean }>>` |
| `features/worlds` | `createWorldAction(scenarioId: string, input: CreateWorldBody)` · `updateWorldSpecAction(worldId: string, spec: PopulationSpec)` · `rebuildWorldAction(worldId: string)` |
| `features/runs` | `createRunGroupAction(input: CreateRunGroupBody)` · `estimateRunGroupAction(input: CreateRunGroupBody-without-requestId \| { agents, replicas?, schedule? })` · `cancelRunGroupAction(runGroupId: string)` · `resumeRunGroupAction(runGroupId: string)` · `draftVariantAction(runGroupId: string): Promise<ApiResult<{ draft: CreateRunGroupBody }>>` (no write; clones config and events with an empty label, FR-EVT-05) |
| `features/reports` | `createReportAction(input: CreateReportBody)` · `retryReportAction(reportId: string, sectionIds?: string[])` |
| `features/interviews` | `createPanelAction(input: CreatePanelBody)` (`dryRun: true` returns `{ estimate }` only) · `retryPanelAction(interviewId: string)` (chat uses R26 directly) |

---

## 8. Access gate (`ACCESS_CODE`)
| Aspect | Behaviour |
|---|---|
| Off by default | If `ACCESS_CODE` is unset or empty, `proxy.ts` is a pass-through and R32 returns `NOT_FOUND` |
| Where | `proxy.ts` at the repository root (Next.js 16 replaces `middleware.ts`; Node.js runtime; exported function `proxy`). `config.matcher = ["/((?!_next/static\|_next/image\|favicon.ico\|robots.txt\|api/inngest\|api/health).*)"]` |
| Always open | `/access` (page), `/api/access`, `/api/health`, `/api/inngest` (protected by the Inngest signature instead), static assets |
| Cookie | Name `pws_access`; value = compact JWS (HS256, `jose`) with claims `{ sub: "pws-team", v: 1, iat, exp: iat + 30 days }`; attributes `HttpOnly; SameSite=Lax; Path=/; Max-Age=2592000`, plus `Secure` in production (or when the request is HTTPS) |
| Signing key | `SHA-256("pws-access-v1:" + ACCESS_CODE)` used as the HMAC key, so rotating the code and redeploying invalidates every cookie (FR-ACC-04) **(spec decision)** |
| Verification | `jwtVerify(token, key, { algorithms: ["HS256"] })` on every matched request; failure = unauthenticated |
| Unauthenticated `/api/*` | **401** JSON envelope `{ ok: false, error: { code: "UNAUTHORIZED", message: "Access code required" } }` |
| Unauthenticated page (incl. server-action POSTs) | **307** redirect to `/access?next=<path+query>`; `next` is accepted only if it starts with `/` and not `//` (open-redirect guard) |
| Sign-in | `/access` form → `POST /api/access`; the code is compared in constant time (`timingSafeEqual` over SHA-256 digests of both strings); success sets the cookie and returns `next`; failure returns a generic 401 and sets nothing. Throttling (10 failures/min/IP → delay) is Later (FR-ACC-06) |
| Sign-out | `DELETE /api/access` clears the cookie (`Max-Age=0`) |

---

## 9. Security headers and request hygiene

Static headers are set for every route in `next.config.ts` `headers()` (`source: "/:path*"`):

| Header | Value |
|---|---|
| `Content-Security-Policy` | Set per request by `proxy.ts` on document responses: `default-src 'self'; script-src 'self' 'nonce-…' 'strict-dynamic'` (plus `'unsafe-eval'` in development only); `style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; font-src 'self'; connect-src 'self'; object-src 'none'; base-uri 'self'; form-action 'self'; frame-ancestors 'none'; upgrade-insecure-requests` (HTTPS requests only, PD-12). The root layout reads `x-nonce`. Fonts are self-hosted by `next/font`; no third-party origins |
| `X-Content-Type-Options` | `nosniff` |
| `Referrer-Policy` | `strict-origin-when-cross-origin` |
| `Permissions-Policy` | `camera=(), microphone=(), geolocation=(), browsing-topics=()` |
| `Strict-Transport-Security` | `max-age=63072000; includeSubDomains; preload` (production only) |
| `X-Frame-Options` | `DENY` (legacy companion of `frame-ancestors`) |

Request hygiene: no CORS headers are emitted (same-origin only); state-changing route handlers reject requests whose `Origin` header is present and differs from the app origin (403, `code: "UNAUTHORIZED"`, `details.reason: "forbidden_origin"`); JSON bodies are capped at 1 MB (except R6 uploads); secrets never appear in responses, job events or logs.

### 9.1 Mapping to the `AppError` classes in `docs/CONVENTIONS.md` §4.3

This file is authoritative for the wire format; the classes keep their names and map to the eight wire codes with a `details.reason`:

| Class (CONVENTIONS) | Wire code · HTTP | `details.reason` |
|---|---|---|
| `ValidationError` | `VALIDATION` · 400 | — (`issues[]`) |
| `UnauthorizedError` / `ForbiddenOriginError` | `UNAUTHORIZED` · 401 / 403 | — / `forbidden_origin` |
| `NotFoundError` | `NOT_FOUND` · 404 | — |
| `ConflictError` (subclass `InvalidStateError`) | `CONFLICT` · 409 | per route (`scenario_not_ready`, `has_run_groups`, …) |
| `PayloadTooLargeError` | `LIMIT_EXCEEDED` · 413 | `upload_too_large`, `body_too_large` |
| `UnsupportedMediaError` / `ParseError` | `VALIDATION` · 400 | `unsupported_type` / `no_text`, `corrupt_file` |
| `LimitExceededError` / `CostCapError` | `LIMIT_EXCEEDED` · 422 | `limit` names the `MAX_*` / `group_cost_cap` |
| `UrlFetchError` | `VALIDATION` · 400 | `blocked_address`, `fetch_failed`, `fetch_timeout`, `unsupported_content_type` |
| `RateLimitedError` | `LIMIT_EXCEEDED` · 429 | `rate_limited` (`retryAfterMs`) |
| `UpstreamAiError` | `UPSTREAM_AI` · 503 / 502 | `provider_unavailable` / `output_invalid` |
| `JobEnqueueError` | `INTERNAL` · 503 | `job_enqueue_failed` (the new rows are marked failed; retry the action or Resume) |
| `InternalError` | `INTERNAL` · 500 | — |

---

## 10. Phase 3 implementation decisions (T3.1–T3.3)

These refine the contract above; the plan numbers are kept for traceability.

| PD | Decision |
|---|---|
| 6 | A value below a minimum is 400 (Zod); above a domain cap it is 422 `LIMIT_EXCEEDED` with `details.limit`. Custom schedules over 30 rounds or 48 hours per round are 422 (`MAX_ROUNDS`, `MAX_ROUND_HOURS`) and are checked before the engine's own 400 schedule validation. |
| 8 | ETag version: `progress.version` where it exists (R16: sum over replicas, R19), else an FNV-1a hash of the payload (R3, R11, R23, R28). |
| 10 | With the gate on, anonymous callers of R30 see `{ status, access, time }` only. |
| 16 | Event-id attempts count earlier `<aggregate>.status` job events: `to: queued` for worlds, `reason: "retry"` for reports and panels; the first request is attempt 1. |
| 17 | R16 has no 2 s aggregate cache (CONVENTIONS forbids module-level caches); the ETag is computed before the aggregate, so unchanged polls end at 304. |
| 19 | R10 segment-source overrides are written to `scenarios.settings` (the build job reads them). |
| 20 | Template default events that do not fit the schedule or world are dropped with a warning; user events outside the schedule are 400 `event_outside_schedule`. |
| 22 | A failed `run/cancel.requested` signal is logged, not fatal: the database flag already stops every step. |
| 23–24 | CSV filenames `<question-slug-48>-<id-8>-<table-slug>.csv`; text cells starting with `= + - @` TAB CR get a leading apostrophe unless they are signed numbers; numbers are untouched. |
| 25 | PATCH settings merge top-level keys. |
| 26 | R15 reports an over-cap estimate as a warning; R14 refuses it (422). |
| 27 | Reports and panels refuse an estimate above `MAX_REPLICA_COST_USD`. |
| T3.3-1 | R21 `round=0` and thread mode read the replica's own posts (per-run seed copies exist from run init); a replica that has not initialised yet has none. |
| T3.3-2 | Report retry (R25): `partial` goes to `generating` at once (the failed or listed sections reset to `pending`), `failed` goes to `queued`, both before the event is sent; the evidence-pack step's own transition is then a no-op. Panel retry (R29) moves `failed` to `queued` before sending. |
| T3.3-4 | R22: a `completed_partial` group needs at least one completed replica, else 409 `no_usable_replica`. |
| T3.3-5 | `tryExampleAction` derives `requestId`s from `(scenarioId, purpose)` (UUIDv5 layout) for its world and baseline run group, so a double click replays instead of duplicating. Its `after()` pipeline is bounded by the hosting route's `maxDuration` (the dashboard page sets 300 s); the waits are `API_LIMITS.EXAMPLE_WAIT_MS` (240 s) and `EXAMPLE_GRACE_MS` (4 s). |
| T3.3-6 | R27 `quota` selection keeps the first N agents of each segment in the engine's draw order. R23's ETag is `updatedAt` plus the section statuses (no payload hash). Ordinal retries exhausted on R27 give 409 `panel_ordinal_busy`. |
| T3.3-3 | The R26 pre-stream checks (agent, replica, `run_not_started`, `interview_mismatch`, 40-turn cap with `limit: "MAX_CHAT_TURNS"`) run in the command; the engine repeats the cap atomically (`limit: "chat_user_turns"`). |
