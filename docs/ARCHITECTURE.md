# Parallel World Simulator — Architecture

Status: **v1.0** (2026-10-18) · Derived from `docs/design/DESIGN.md` v0.3 (approved). On any conflict DESIGN wins: fix this file, not the code.
Audience: engineers and AI agents who change the system. Read it before touching `lib/jobs`, `lib/engine`, `lib/ai`, `app/api`, `proxy.ts`, env configuration or deployment.
Related specs: `REQUIREMENTS.md` (FR/NFR ids) · `API.md` (wire contracts, error codes, events, commands) · `DATA_MODEL.md` ("DM": tables, enums, state machines) · `ENGINE.md` (algorithms, invariants) · `UI_DESIGN_SYSTEM.md` · `FOLDER_STRUCTURE.md` · `CONVENTIONS.md` · `TESTING.md` · `DEPLOYMENT.md`. Where API.md or DM define a contract, this file summarises it and links to it.
Markers: **(doc decision)** = a choice made here that DESIGN, API.md and DM do not make; all are indexed in §14. **verified 2026-10-18** = checked that day against vendor docs, the docs bundled in `node_modules/next/dist/docs`, or the installed package typings. **scaffold** = already present in the repository.

---

## 1. System at a glance
PWS is one Next.js 16 App Router application on Vercel. The simulation **engine** is a library of plain async TypeScript functions that read and write Postgres; it knows nothing about HTTP, Next.js or Inngest. Long work (knowledge extraction, world building, simulation rounds, reports, panels) runs as **durable jobs**: Inngest calls back into the app once per step (or per checkpointed batch of steps), and every step persists its results, so the database is the checkpoint. LLM calls go through a small AI layer over the Vercel AI SDK 7 provider registry.

Three infrastructure axes are swappable by environment variable; this is what lets a fresh clone run with no accounts (FR-MOCK-04):

| Axis | Production | Zero-setup local, tests, CI | Selected by |
|---|---|---|---|
| Database | Supabase Postgres via postgres.js + Drizzle; transaction pooler :6543 with `prepare: false` | PGlite (Postgres in WASM) in `./.data/pglite`, or `memory://` | `DATABASE_DRIVER` (derived) |
| Jobs | `InngestDriver`: Inngest Cloud → `/api/inngest` | `InlineDriver`: in-process FIFO queue | `JOB_DRIVER` (default `inline`) |
| LLM | Anthropic via `@ai-sdk/anthropic` (OpenAI, OpenRouter optional) | deterministic, seeded mock provider | `AI_PROVIDER` (inferred from keys) |

## 2. Context view (C4 level 1)
```mermaid
flowchart LR
  user([Team member · browser])
  op([Operator])
  pws["Parallel World Simulator<br/>Next.js 16 on Vercel Pro"]
  db[("Supabase Postgres")]
  inn["Inngest Cloud<br/>queue · step state · retries"]
  llm["LLM API<br/>Anthropic or alternative"]
  web["Public web pages<br/>(URL seeds)"]
  user -->|HTTPS, optional access code| pws
  pws -->|SQL over TLS| db
  pws -->|send events| inn
  inn -->|signed HTTPS step calls| pws
  pws -->|AI SDK over HTTPS| llm
  pws -->|guarded GET only| web
  op -.->|dashboards| inn
  op -.->|dashboards| db
```
Trust boundaries: the browser is untrusted; calls from Inngest are authenticated by the signing key (`serve()` verifies them, FR-ACC-05); outbound web traffic happens only through the SSRF guard (§10.2); seed text is confidential and stored only in the team's database, but it is sent to the configured LLM provider for generation (NFR-15). Mock mode sends nothing anywhere.

## 3. Container view (C4 level 2)
```mermaid
flowchart TB
  subgraph B[Browser]
    html[Server-rendered pages]
    cc["Client components<br/>forms · SWR polling · charts · force graph · chat"]
  end
  subgraph V["Vercel project · Fluid compute · Node 22 or 24"]
    proxy["proxy.ts<br/>CSP nonce + optional access gate"]
    rsc[RSC pages + server actions]
    rh["Route handlers /api/*"]
    ir["/api/inngest · serve() · maxDuration 300"]
    core["In-process libraries<br/>features/*/commands → lib/jobs · lib/engine → lib/ai · lib/db · lib/ingest"]
  end
  subgraph S[Managed services]
    inn[("Inngest")]
    pg[("Supabase Postgres")]
    llm[("LLM API")]
  end
  cc -->|GET every 2.5 s| rh
  cc -->|form posts| rsc
  proxy --> rsc
  proxy --> rh
  rsc --> core
  rh --> core
  ir --> core
  core -->|send events| inn
  inn -->|POST per step or checkpointed batch| ir
  core --> pg
  core --> llm
```

| Container | Responsibility | Limits that shape the design |
|---|---|---|
| Client components | interaction; poll route handlers; stream the interview chat | no DB or LLM access, no secrets: only props and `/api/*` |
| RSC pages + server actions | initial render through feature queries; form mutations through feature commands | server action body 1 MB by default (verified 2026-10-18); every page is dynamic |
| Route handlers `/api/*` | the HTTP API (envelope `{ ok, data }` / `{ ok, error }`, API.md §1), uploads, polling, streams | request and response bodies 4.5 MB; `maxDuration` 30 s unless a route states otherwise (API.md §2) |
| `/api/inngest` | executes job steps for Inngest (scaffold) | `maxDuration = 300`; checkpoint `maxRuntime` 150 s (§7.6) |
| `proxy.ts` | CSP nonce for documents; access gate when `ACCESS_CODE` is set | Next 16 Proxy, Node.js runtime only, static matcher; covers server actions on matched paths (verified 2026-10-18) |
| Inngest | event bus, step memoization, retries, concurrency, cancellation | Free: 5 concurrent steps account-wide, 50k executions/month (runs slow down, they do not fail). Pro ($99/month): 100 concurrent steps |
| Postgres | all state: inputs, checkpoints, outputs, telemetry | pooler connection limit depends on the Supabase compute size; no `LISTEN/NOTIFY` on the transaction pooler, so the UI polls |

## 4. Component view
### 4.1 Module map
```mermaid
flowchart TB
  pages["app/ pages + layouts"] --> feat["features/area: components · actions · commands · queries · hooks · schemas"]
  pages --> comps["components/: ui · layout · charts · shared"]
  feat --> comps
  api["app/api route handlers"] -->|commands, queries, schemas| feat
  feat -->|commands send events| jobs["lib/jobs: driver · events · dispatch · functions · progress"]
  feat -->|domain logic| facade["lib/engine facade (index.ts) + schemas"]
  feat -->|repository reads and writes| db["lib/db: client · schema · repositories · migrations"]
  ingr["app/api/inngest"] --> jobs
  jobs --> facade
  jobs -->|progress, job events, dispatch| db
  facade --> eng["engine internals: knowledge · population · agents · social-graph · rounds · metrics · narratives · report · interview"]
  eng --> db
  eng --> ai["lib/ai: provider · structured · stream · cost · prompts · mock"]
  eng --> ingest["lib/ingest: parse · url-fetch · upload · chunk"]
  eng --> tpl["lib/templates"]
  ai -.->|llm_calls via injected callback| db
```
`lib/config` and `lib/utils` are leaf modules used by every server layer and are omitted from the diagram.

### 4.2 Responsibilities and allowed dependencies (the lint policy in §8.2 mirrors this table)
| Module | Responsibility | Public entry points | May import | Must never import |
|---|---|---|---|---|
| `app/` pages, layouts | routing, page composition, `await params`, pass DTOs to features | `page.tsx`, `layout.tsx`, `fonts.ts` | `features/*` (components, queries), `components/*`, `lib/config/app`, `lib/templates`, client-safe `lib/utils` | `lib/db`, `lib/ai`, `lib/ingest`, engine internals |
| `app/api/**` | HTTP adapters: parse → feature command or query → envelope | `route.ts` | `features/*` (commands, queries, schemas), `lib/utils`, `lib/config`; `lib/jobs/functions` only in `api/inngest` | `lib/db`, `lib/ai`, engine internals, UI components |
| `proxy.ts` | CSP nonce, access gate | `proxy` | `lib/utils/access-token`, `lib/config/env` | everything else |
| `features/<area>` | UI module per area: components, server actions, **commands** (server-only use cases: parse → guards → repository writes → job event → driver, API.md §7), **queries** (server-only reads), client hooks, request schemas | individual files | `components/*`, `lib/templates`, `lib/config/app`, `lib/utils`; commands and queries only: `@/lib/engine` (+ schemas), `lib/db/repositories`, `lib/jobs` (driver, dispatch) | other features, `lib/ai`, `lib/ingest` (seed parsing goes through the engine facade) |
| `components/` | presentational UI: shadcn primitives, layout, charts, shared pieces | individual files | client-safe `lib/utils`, `lib/config/app`, types from `lib/engine/schemas` | `features/*`, every server module |
| `lib/jobs` | job definitions, drivers, event schemas, dispatcher, progress, cancel and resume semantics | `driver.ts`, `events.ts`, `dispatch.ts`, `functions/index.ts`, `inngest.ts` | `@/lib/engine`, `lib/db` (repositories for progress, job events, dispatch), `lib/config`, `lib/utils`, `inngest`, `next/server` (`after` only) | `app/`, `features/` |
| `lib/engine` | domain logic: scenarios and seeds, knowledge, population, agents, graph, runs, rounds, metrics, narratives, report, interview, examples | `index.ts` (facade), `schemas/**` | `lib/db` (repositories, types), `lib/ai` (client interface), `lib/ingest`, `lib/templates`, `lib/config`, `lib/utils` | `next`, `react`, `inngest`, `ai`, `@ai-sdk/*`, `drizzle-orm`, `postgres`, `lib/jobs` |
| `lib/ai` | provider registry, structured and streamed calls, retries, cost, prompts, mock | `provider.ts`, `structured.ts`, `stream.ts`, `cost.ts` | `ai`, `@ai-sdk/*`, `@openrouter/ai-sdk-provider`, `lib/engine/schemas`, `lib/config`, `lib/utils` | `lib/db`, other engine modules, `next`, `inngest` |
| `lib/db` | Drizzle client (postgres or pglite), schema, migrations, repositories | `client.ts`, `repositories/index.ts`, `schema/index.ts`, `test-db.ts` | `drizzle-orm`, `postgres`, `@electric-sql/pglite`, `lib/engine/schemas` (JSONB validation), `lib/config`, `lib/utils` | other engine modules, `lib/ai`, `lib/jobs`, `next` |
| `lib/ingest` | parsers, SSRF-guarded URL fetch, upload validation, chunking | `parse/index.ts`, `url-fetch.ts`, `upload.ts`, `chunk.ts` | `unpdf`, `mammoth`, `linkedom`, `@mozilla/readability`, `node:*`, `lib/config`, `lib/utils` | `lib/db`, `lib/engine`, `lib/ai` |
| `lib/templates` | scenario and report templates, question bank, segment library, example scenarios: pure data | `index.ts` | `lib/engine/schemas` | anything stateful |
| `lib/config` | `app.ts` (names), `env.ts` (validated env), `models.ts` (role → model, `ALLOWED_MODELS`), `limits.ts`, `version.ts` | individual files | `zod` | everything else |
| `lib/utils` | errors, Result, API envelope and route wrapper, logger, ids, formatting, `cn` | individual files (`index.ts` exports `cn` only) | `lib/config` | everything else |

Two rules from `UI_DESIGN_SYSTEM.md` §10.1 also apply: `components/*` never import `features/*`, and features never import each other (shared pieces move up to `components/`). Inside a feature only `commands.ts`, `queries.ts` and `actions.ts` are server code; UI files receive data as props or through `/api/*`.

## 5. Runtime model: what executes where
| Execution | Trigger | Budget | Rules |
|---|---|---|---|
| RSC page render | navigation | aim < 1 s | `features/<area>/queries.ts` calls `await connection()` first (verified 2026-10-18) so nothing touching the DB is prerendered at build; no LLM calls |
| Server action | form POST to the page route | 1 MB body | parse, call the feature command, `revalidatePath()`; return `ApiResult<T>` (API.md §7) |
| Route handler | `fetch` from the client, scripts, tests | 4.5 MB body; 30 s (seeds 60 s) | `withRoute()` wrapper: envelope, `cache-control: no-store`, `x-request-id`, error mapping |
| Streamed interview | `POST /api/interviews` | `maxDuration = 300`, `maxOutputTokens = 800` (API.md §4.1) | one LLM stream; the agent turn is persisted in `onEnd` |
| Inngest invocation | Inngest → `POST /api/inngest` | `maxDuration = 300`, checkpoint `maxRuntime` 150 s | runs one or more steps; each step targets ≤ 60 s, planned ceiling 120 s |
| Inline job | `InlineDriver.enqueue` | process lifetime | local, tests, CI, mock-mode demos only (§9.4) |

Fluid compute lets concurrent invocations share one instance and its module state, and memory is billed while a function waits on the LLM. Module-level singletons are therefore allowed only for stateless or intentionally shared resources (DB handle cached on `globalThis` in `lib/db/client.ts`, the job driver cached on `globalThis` in `lib/jobs/runtime.ts` so every request shares the inline queue, provider registry, Inngest client); anything per run or per request (concurrency limiters, accumulators, caches) is created per step or per request **(doc decision)**.

## 6. Key flows
Command names follow API.md §7; event payloads and ids follow API.md §6.1.

### 6.1 Create a scenario and ingest seeds
```mermaid
sequenceDiagram
  actor U as User
  participant UI as Wizard (client)
  participant CMD as Scenario and seed commands
  participant API as Seeds and extract routes
  participant ENG as Engine facade
  participant ING as lib/ingest
  participant DB as Postgres
  participant JOB as JobDriver
  U->>UI: question, template, population settings
  UI->>CMD: createScenarioAction (server action)
  CMD->>DB: insert scenario (status draft)
  CMD-->>UI: ApiResult with the scenario, then the Seeds step
  loop each seed (file, URL or text)
    UI->>API: multipart file | {url} | {text}
    API->>ENG: addSeed via the seeds command
    ENG->>ING: validateUpload + parse, or fetchUrl (SSRF guard) + parse
    ENG->>DB: insert a seed_documents row (text, content hash, metadata, no raw bytes)
    API-->>UI: 201 envelope with the seed
  end
  UI->>API: POST /api/scenarios/{id}/extract
  API->>DB: startExtraction command sets status ingesting
  API->>JOB: enqueue scenario/extract.requested {scenarioId}
  API-->>UI: 202
  Note over JOB,DB: extract-knowledge runs chunk → extract-batch-NN (≤ 8 chunks) → merge-entities → finalize (status ready)
  UI->>API: poll GET /api/scenarios/{id} until ready or failed
```

### 6.2 Build the world
```mermaid
sequenceDiagram
  participant UI as Scenario hub
  participant API as Worlds route
  participant CMD as World commands
  participant INN as Inngest
  participant FN as build-world
  participant ENG as Engine
  participant AI as lib/ai
  participant DB as Postgres
  UI->>API: build (N, segment overrides)
  API->>CMD: createWorld(input)
  CMD->>DB: insert world (queued, seed)
  CMD->>INN: send world/build.requested {scenarioId, worldId, reuseSpec}
  API-->>UI: 201 {worldId}
  INN->>FN: invoke via /api/inngest
  FN->>ENG: step population-spec
  ENG->>AI: analyst call, PopulationSpec schema pair
  ENG->>DB: store spec (guardrails applied)
  par agents-batch-NN (≤ 50 agents, ≤ 5 persona calls)
    FN->>ENG: personas for one slice of the seeded sample (numeric attributes fixed by the sampler)
    ENG->>DB: upsert agents
  end
  FN->>ENG: step social-graph (deterministic, seeded)
  FN->>ENG: step seed-posts
  FN->>ENG: step finalize (status ready)
  UI->>API: poll GET /api/worlds/{id}
```

### 6.3 Run-group lifecycle
```mermaid
sequenceDiagram
  participant UI as Run page (SWR every 2.5 s)
  participant API as /api/run-groups
  participant CMD as Run commands
  participant DB as Postgres
  participant INN as Inngest
  participant SG as start-run-group
  participant RS as run-simulation (one per replica)
  UI->>API: POST {worldId, variant, config, events, requestId}
  API->>CMD: createRunGroup(input)
  CMD->>DB: check limits + cost estimate, insert run_group, R runs (queued, seed = base + i), run_events
  CMD->>INN: send run/start.requested {runGroupId}
  API-->>UI: 201 {runGroupId}
  INN->>SG: invoke
  SG->>DB: step dispatch (free slots up to MAX_CONCURRENT_RUNS go to queued replicas, dispatched_at set)
  SG->>INN: send run/replica.requested for each dispatched replica
  par each dispatched replica
    INN->>RS: invoke
    RS->>DB: init (status running, resume point, pending round rows)
    loop r = start round .. last round
      RS->>DB: round-RR-events (run_events, world variables, activation → batch count B)
      loop b = 1 .. B, ≤ 20 LLM-active agents each
        RS->>DB: round-RR-batch-BB (cancel and cost gates, agent turns, upserts, llm_calls, progress)
      end
      RS->>DB: round-RR-settle (numeric update for every agent, metrics, progress)
      opt every 4 rounds and the last round
        RS->>DB: round-RR-narratives
      end
    end
    RS->>DB: finalize (run completed, recomputeGroupStatus, dispatch the next queued replica)
  end
  loop every 2.5 s until every replica is terminal (ETag, 304 when unchanged)
    UI->>API: GET /api/run-groups/{id}
    API->>DB: runs.progress + run_rounds metrics → median and 10–90% band
  end
  opt the group became terminal and auto-report is on (DM §8.3)
    RS->>DB: insert the report row in the same transaction
    RS->>INN: send report/generate.requested {reportId}
  end
```

### 6.4 Cancel and resume
```mermaid
sequenceDiagram
  participant UI as Run page
  participant API as Cancel and resume routes
  participant DB as Postgres
  participant INN as Inngest
  participant RS as run-simulation
  UI->>API: POST cancel (after inline confirm)
  API->>DB: cancelRunGroup sets cancel_requested, marks every unfinished replica cancelled, recomputeGroupStatus
  API->>INN: send run/cancel.requested {runGroupId, runId} per replica
  INN-->>RS: cancelOn matches, no further step is scheduled
  Note over RS,DB: an in-flight step may finish, its writes are harmless, progress writes require status running
  UI->>API: POST resume
  API->>DB: resumeRunGroup moves failed or cancelled replicas to queued and clears cancel_requested
  API->>INN: dispatch sends run/replica.requested {resume true} with a new event id
  INN->>RS: new execution, init finds the last settled round and continues at the next one
```
Cancel is optimistic **(doc decision)**: `cancelOn` stops Inngest from scheduling further steps, so a replica that is between steps would never reach a step that observes `cancel_requested`. `cancelRunGroup` therefore marks unfinished replicas `cancelled` itself (DM §8.3 allows `running → cancelled` on the cancel path), which satisfies FR-RUN-14 (all unfinished replicas show cancelled at once). The flag still stops the inline driver and any step that starts anyway. Resume never recomputes settled rounds (FR-RUN-15).

### 6.5 Report generation
```mermaid
sequenceDiagram
  participant UI as Report page
  participant API as /api/reports
  participant CMD as Report commands
  participant INN as Inngest
  participant GR as generate-report
  participant AI as lib/ai (writer)
  participant DB as Postgres
  UI->>API: POST {runGroupIds, template, requestId}
  API->>CMD: createReport(input)
  CMD->>DB: insert report (queued)
  CMD->>INN: send report/generate.requested {reportId}
  INN->>GR: invoke
  GR->>DB: evidence-pack (deterministic metrics, bands, top posts, narratives, panels, facts, cost)
  par section-{sectionId} for each template section
    GR->>AI: writer call with the pack excerpt and the citation rule
    GR->>DB: upsert the section (visible as soon as written)
  end
  GR->>AI: summary-and-predictions
  GR->>DB: assemble (validate quotes against stored posts, drop unverifiable ones, audit stats, ready or partial)
  UI->>API: poll GET /api/reports/{id}, export as Markdown
```

### 6.6 Single interview (streamed) and panel survey (job)
```mermaid
sequenceDiagram
  actor U as User
  participant CH as Interview chat (useChat)
  participant API as POST /api/interviews
  participant ENG as engine.interview
  participant AI as lib/ai (stream)
  participant DB as Postgres
  U->>CH: question
  CH->>API: {interviewId?, runId, agentId, message}
  API->>ENG: prepare context (persona prefix, final state, memory, run brief)
  ENG->>DB: load agent, state and memory, create the interview (active) if new, append the user turn
  API->>AI: streamText (agent role, maxOutputTokens 800)
  AI-->>CH: UI message stream (SSE)
  AI->>DB: onEnd appends the agent turn and inserts llm_calls
```
```mermaid
sequenceDiagram
  participant UI as Panel builder
  participant API as POST /api/interviews/panel
  participant CMD as Interview commands
  participant INN as Inngest
  participant RP as run-panel
  participant AI as lib/ai
  participant DB as Postgres
  UI->>API: {runId, agent selection, questions, requestId}
  API->>CMD: createPanel(input), cost estimate checked
  CMD->>DB: insert interview (panel, queued)
  CMD->>INN: send interview/panel.requested {interviewId}
  loop batch-NN, ≤ 20 agents
    RP->>AI: free-text answers (agent role), then scale or price mapping (analyst role)
    RP->>DB: upsert answers with both the text and the mapped value
  end
  RP->>DB: aggregate (distributions by segment, PSM, Gabor-Granger, status completed)
  UI->>API: poll GET /api/interviews/{id}
```

## 7. Orchestration and the job driver abstraction
### 7.1 Rules
1. Engine steps are plain functions `(ctx, input) => Promise<output>`; the database is the checkpoint, never in-memory state.
2. Jobs are driver-neutral `JobDefinition`s in `lib/jobs/functions/`; `drivers/inngest.ts` and `drivers/inline.ts` adapt the same definitions, so step names and job events are identical under both drivers (FR-MOCK-05) **(doc decision)**.
3. Every side effect (DB write, progress, job event, event send) happens inside a step. Code between steps is pure control flow over step results, because Inngest re-executes it on every re-entry.
4. Step results are tiny (`{ ok: true, counts }`, < 4 KB, API.md §6.3), never posts, prompts or documents (Inngest caps: 4 MiB per step output, 32 MiB run state, 1,000 steps per run).
5. Steps are idempotent: upserts keyed by natural keys such as (run, round, batch) (unique constraints in DM); `llm_calls` and `job_events` are append-only because every attempt really happened.
6. Step budget: ≤ 25 LLM calls and ≤ 16 concurrent calls per step, ≤ 20 LLM-active agents per batch, target ≤ 60 s, planned ceiling 120 s (FR-COST-06).
7. Steps inside one run are sequential except declared parallel groups; parallelism comes from replicas and from in-step LLM concurrency (DESIGN §3).

### 7.2 The contract (`lib/jobs/driver.ts`; event schemas in `lib/jobs/events.ts`)
```ts
import type { EngineContext } from "@/lib/engine";

export type Json = string | number | boolean | null | Json[] | { [key: string]: Json };

/** Event catalogue = DESIGN §3.1 and API.md §6.1. Inferred from the Zod schemas in lib/jobs/events.ts. */
export type JobEventMap = {
  "scenario/extract.requested": { scenarioId: string };
  "world/build.requested": { scenarioId: string; worldId: string; reuseSpec: boolean };
  "run/start.requested": { runGroupId: string };
  "run/replica.requested": { runGroupId: string; runId: string; resume: boolean };
  "run/cancel.requested": { runGroupId: string; runId: string };
  "report/generate.requested": { reportId: string; sectionIds?: string[] };
  "interview/panel.requested": { interviewId: string };
};
export type JobEventName = keyof JobEventMap;
export type JobEvent<N extends JobEventName = JobEventName> = {
  readonly name: N;
  readonly data: JobEventMap[N];
  /** Deterministic dedupe id from API.md §6.1, e.g. "run-replica:<runId>:<dispatchCount>". */
  readonly id: string;
};

/** Producer side, used by feature commands and the dispatcher. */
export interface JobDriver {
  readonly kind: "inngest" | "inline";
  enqueue(events: JobEvent | readonly JobEvent[]): Promise<void>;
  /** Best-effort stop signal; runs.cancel_requested in the database stays the source of truth. */
  requestCancel(target: { runGroupId: string; runId: string }): Promise<void>;
}

/** Consumer side, built by the driver for every execution of a job. */
export interface StepContext {
  /** Runs fn once per job execution: memoized by name (Inngest), single attempt inline. */
  runStep<T extends Json>(name: string, fn: () => Promise<T>): Promise<T>;
  /** Independent steps: parallel under Inngest, sequential in array order inline. */
  runParallel<T extends Json>(steps: ReadonlyArray<{ name: string; fn: () => Promise<T> }>): Promise<T[]>;
  /** Emits events exactly once per job execution. */
  sendEvent(name: string, events: JobEvent | readonly JobEvent[]): Promise<void>;
}

/** `run_group`: start-run-group logs against its group (job_events.ref_type run_group); update() is a no-op for it, replicas carry progress. */
export type JobSubject = { kind: "scenario" | "world" | "run_group" | "run" | "report" | "interview"; id: string };

export interface ProgressReporter {
  /** Writes RunProgress (API.md §5.1) or JobProgress (DM §5); a no-op once the subject is terminal. */
  update(patch: Record<string, Json>): Promise<void>;
  /** Appends one job_events row with a stable code (API.md §5.2); call only inside a step callback. */
  log(level: "debug" | "info" | "warn" | "error", code: string, message: string, data?: Record<string, Json>): Promise<void>;
}

export type JobOutcome = { status: "completed" | "completed_partial" | "cancelled" | "skipped"; reason?: string };

export interface JobDefinition<N extends JobEventName = JobEventName> {
  readonly id: string;                     // Inngest function id, kebab-case, never renamed
  readonly trigger: N;
  readonly retries: 0 | 1 | 2 | 3;         // explicit even though Inngest defaults to 3
  readonly concurrency: readonly { readonly limit: number; readonly key?: string }[]; // ≤ 2 constraints
  readonly cancelOnRunId?: boolean;        // true for run-simulation
  subject(data: JobEventMap[N]): JobSubject;
  handler(ctx: { event: JobEvent<N>; step: StepContext; progress: ProgressReporter; engine: EngineContext }): Promise<JobOutcome>;
  /** After the last attempt: aggregate failed with ErrorInfo, follow-up transitions. The driver has already written the job's single `error` event; onFailure never writes another. */
  onFailure(ctx: { event: JobEvent<N>; error: { code: string; message: string }; engine: EngineContext }): Promise<void>;
}
```
Drivers write `step.started` and `step.completed` (duration, LLM calls, cost) and `step.retry` job events automatically, and exactly one `error` event per failed job (`{ step, attempt, message }`, API.md §5.2) before they call `onFailure`, so handlers and `onFailure` log only domain facts with the codes in API.md §5.2 (`cost.cap_reached`, `llm.fallback`, `narratives.ids_removed` …).

### 7.3 Engine step contract (`lib/engine/context.ts`, exported by the facade)
```ts
export interface EngineContext {
  readonly repos: Repositories;        // lib/db/repositories bound to getDb(): all SQL lives there
  readonly ai: AiClient;               // role-based calls; records llm_calls through an injected callback
  readonly clock: { now(): Date };     // injected so tests and mock runs are deterministic
  readonly log: Logger;
  readonly limits: EngineLimits;       // lib/config/limits.ts plus env caps (incl. feedHalfLifeHours, stepGuardLimit)
  readonly env: Env;                   // models, temperatures and LOG_PROMPTS are read from it
  readonly signal: AbortSignal;        // the step deadline; every structured call passes it (ENGINE §0.2)
}
/** What every engine step returns: `summary` is the only part that crosses the step boundary. */
export type StepResult<S extends Json = Json> = { summary: S; events: readonly DomainEvent[]; progress: { [key: string]: Json } | null };
/** Every engine step has this shape; both drivers call it the same way. */
export type EngineStep<I, S extends Json = Json> = (ctx: EngineContext, input: I) => Promise<StepResult<S>>;
```
A step reads its inputs from the DB by id, writes one bulk upsert per table, and returns a small summary. Randomness comes only from `lib/engine/random.ts`, as xoshiro128** streams keyed by `(seed, purpose, round, agent)` rather than one stream shared across steps (ENGINE §1), so retries and resumes reproduce the same draws. Expected failures (cost cap, step budget, guardrail violation, invalid output after repair, cancellation seen at the gate) are returned as `Result`; infrastructure failures throw `AppError` with a `retryable` flag (`CONVENTIONS.md` §4). Steps know nothing about drivers, HTTP or Next.js.

### 7.4 Job control flow: `run-simulation` (pseudo-code)
```text
run-simulation(event {runGroupId, runId, resume, dispatchCount})   # every arrow is one step; loops run over memoized values
  plan = step "init"                     → cancel gate + dispatch fence, status running, resume point → {startRound, rounds, dispatchCount}
  for r in plan.startRound .. plan.rounds
    ev = step "round-RR-events"          → events + world variables + activation → {batches B}
    for b in 1 .. ev.batches
      res = step "round-RR-batch-BB"     → gates (cancel, cost, 900-step budget) → ≤ 20 agent turns → upserts → progress
      if res.stop == cancelled           → return (cancelled; no finalize)
      if res.stop == step_budget         → step "finalize" (completed_partial)
    step "round-RR-settle" (batchStop)   → numeric exposure update for all agents → metrics → progress (a cost-cap stop settles first)
    if no stop and (r % 4 == 0 or r == plan.rounds) → step "round-RR-narratives"
  step "finalize"                        → completed → recomputeGroupStatus (auto-report per DM §8.3)
  sendEvent "follow-ups"                 → auto-report event · run/start.requested → start-run-group "dispatch"
  onFailure                              → failRun (fenced) → the same follow-ups via driver.enqueue
# every gate compares runs.dispatch_count with the job's dispatch (the fence); each step runs on its own context:
# a fresh AI client, signal = AbortSignal.any([timeout(STEP_BUDGET_S), controller]), onWarning = stepWarningSink
```
The other jobs follow API.md §6.2: `extract-knowledge` (`chunk`, `extract-batch-NN` in parallel, `merge-entities`, `finalize`), `build-world` (`population-spec`, `agents-batch-NN` in parallel, `social-graph`, `seed-posts`, `finalize`), `start-run-group` (`dispatch`), `generate-report` (`evidence-pack`, `section-{sectionId}` in parallel, `summary-and-predictions`, `assemble`), `run-panel` (`batch-NN`, `aggregate`).

### 7.5 How the two drivers implement the contract
| Contract | `InngestDriver` (`lib/jobs/drivers/inngest.ts`) | `InlineDriver` (`lib/jobs/drivers/inline.ts`, API.md §6.5) |
|---|---|---|
| `enqueue` | `inngest.send(events)`; `id` becomes the Inngest event id (24 h dedupe) | append to an in-process FIFO; dedupe by `id`; one worker drains it. A scheduler that refuses (`after()` outside a request) rejects the call with 503 `INTERNAL` (`reason: "job_enqueue_failed"`, the scheduler's error as `cause`) and takes back the events the call added, so nothing runs later for rows the command marked failed and a retry with the same id is not deduplicated away |
| job registration | `inngest.createFunction({ id, triggers: { event }, retries, concurrency, cancelOn, onFailure }, handler)`, listed in `lib/jobs/functions/index.ts` and served by `/api/inngest` | worker looks up the definition by trigger and calls `handler` |
| `runStep` | `step.run(name, fn)`: memoized across re-entries, retried with Inngest backoff | runs `fn` once; a failure goes straight to `onFailure` (no retries) |
| `runParallel` | `Promise.all` of `step.run` calls (parallel steps) | sequential in array order (deterministic) |
| `sendEvent` | `step.sendEvent(name, events)` | enqueue after the current step finishes |
| errors | non-retryable `AppError` and invalid payloads (`ZodError`) → `NonRetriableError`; rate limit with retry-after → `RetryAfterError` (both exported by `inngest` 4.24, verified 2026-10-18); `UpstreamAiError` `provider_unavailable` with `details.retryAfterMs` → `RetryAfterError` of that wait in whole seconds (rounded up, at most 300 s); a failed attempt Inngest will retry writes `step.retry` `{ attempt, error }` and logs the original error at warn (`job step retry`, `{ step, attempt, err }`, `attempt` = the one that failed) | every error ends the job |
| failure | the function's `onFailure` handler is idempotent: step `error-event` logs the original error once (`job failed`) and writes the job's single `error` event, then step `on-failure` calls the definition's `onFailure`, so a handler Inngest re-runs after `on-failure` threw never writes a second event. Inngest serialises only an error's name, message, stack, code and cause, so the adapter carries the failed step, its attempt and the original error (Zod issues as paths) in the thrown error's `cause` (`step` is `null` when Inngest failed the run itself, whose message users never see); an invalid payload is logged, never thrown, and gets an `error` event only when it still names its subject | logs the original error once (`job failed`), writes the job's single `error` event (`attempt: 1`), then calls the definition's `onFailure` with a fresh engine; a failure in either or in the engine factory is logged and the queue moves on (no unhandled rejection; a refused schedule leaves no worker behind and surfaces from `enqueue` or `drain()` as the 503 above) |
| cancellation | `cancelOn` event plus `assertNotCancelled` at every step start | `assertNotCancelled` at every step start |
| concurrency | function `concurrency` (counts executing steps; `[{ limit: MAX_CONCURRENT_RUNS }, { limit: 1, key: runId }]` for runs) plus the dispatcher (§7.8) | one job at a time, so runs are fully deterministic |
| durability | survives deploys and crashes (state in Inngest and the DB) | none; lost on process exit; recover with **Resume** |
| on Vercel | normal | the queue runs inside `after()`, bounded by the calling route's `maxDuration`; allowed only with `AI_PROVIDER=mock` (§9.4) **(doc decision)** |
| test helpers | `@inngest/test` `InngestTestEngine` (`execute`, `executeStep`) | `drain()` awaits an empty queue, making at most one schedule attempt per pass (a refusal rejects with the 503, it never spins); `failOnce(stepName)` fault injection (tests only) **(doc decision)** |

### 7.6 Inngest configuration (client and route are scaffold; options verified 2026-10-18 against `inngest` 4.24.0 typings)
```ts
// lib/jobs/inngest.ts (scaffold)
export const inngest = new Inngest({ id: "parallel-world-simulator", checkpointing: { maxRuntime: "150s" } });
// app/api/inngest/route.ts (scaffold): maxDuration must be a literal, route config is statically analysed
export const maxDuration = 300;
export const { GET, POST, PUT } = serve({ client: inngest, functions });

// Options produced by drivers/inngest.ts for run-simulation (values per API.md §6.2)
{
  id: "run-simulation",
  triggers: { event: "run/replica.requested" },               // v4: triggers live in the options object
  retries: 3,
  concurrency: [{ limit: env.MAX_CONCURRENT_RUNS }, { limit: 1, key: "event.data.runId" }],
  cancelOn: [{ event: "run/cancel.requested", if: "async.data.runId == event.data.runId" }],
  onFailure: /* adapter: the single error job event; definition: run failed with ErrorInfo, recomputeGroupStatus, dispatch */,
}
```
The `match` option of `cancelOn` is marked `@deprecated Use if instead` in the 4.24 typings, so this section and API.md §6.2 both use the `if` expression. Function table (API.md §6.2): `extract-knowledge` and `build-world` with `{ limit: 1, key: <subject id> }`; `start-run-group` `{ limit: 1, key: runGroupId }`; `run-simulation` as above; `generate-report` and `run-panel` `[{ limit: 2 }, { limit: 1, key: <subject id> }]`; all with `retries: 3`.

Timing invariant **(doc decision)**: `maxRuntime` is "the maximum amount of time the function should be allowed to checkpoint before falling back to async execution" (SDK typings): it only stops new steps from starting, and a running step continues past it, so a step that starts just before the deadline must still finish inside the route cap. Keep `maxRuntime + step budget + safety margin ≤ route maxDuration`, i.e. `maxRuntime` = 300 − 120 − 30 = 150 s. The constants live in `lib/config/limits.ts` (`CHECKPOINT_MAX_RUNTIME_S` is derived from the other three, never typed in) and `limits.test.ts` asserts the inequality and that the route's literal `maxDuration` matches. If `504 FUNCTION_INVOCATION_TIMEOUT` appears on `/api/inngest`, split the step or lower the step budget (and with it `maxRuntime`); on Pro the route may go up to 800 s.

### 7.7 Step naming (API.md §6.3)
- Lowercase, hyphenated, numbers 1-based and zero-padded to two digits: `init`, `round-07-events`, `round-07-batch-02`, `round-07-settle`, `round-08-narratives`, `finalize`, `dispatch`, `chunk`, `extract-batch-03`, `merge-entities`, `population-spec`, `agents-batch-04`, `social-graph`, `seed-posts`, `evidence-pack`, `section-verdict`, `summary-and-predictions`, `assemble`, `batch-01`, `aggregate`. The same names appear in `llm_calls.step_id` and `job_events.step_id`.
- Never put timestamps, attempt numbers, random values or display text in a name.
- Names are a compatibility surface: Inngest replays memoized steps by name, so renaming a step re-executes it for runs in flight (safe because idempotent, but it costs LLM calls). Rename only with a CHANGELOG note.
- Steps per replica = `2 + Σ_r (2 + B_r) + ⌈R / 4⌉`; the maximum (30 rounds, `maxActivePerRound` 120 → 6 batches) is 250. `run-simulation` refuses to plan beyond 900 steps (`budget.step_guard`; the replica ends `completed_partial`, reason `step_budget`).

### 7.8 Status machines, group status, dispatch
- Statuses (DM §3, §8): scenario `draft → ingesting → ready | failed` (**Retry** re-emits extraction); world `queued → building → ready | failed`; replica `queued → running → completed | completed_partial | failed | cancelled`, with Resume moving `failed | cancelled → queued`; report `queued → generating → ready | partial | failed` (finished sections survive); interview chat `active`, panel `queued → running → completed | failed`.
- Group status is never set directly: `recomputeGroupStatus(groupId)` derives it inside the transaction that changes any replica, after locking the group row (`select … for update`), so two replicas finishing together cannot both miss the final transition. Lock order is always the run row first, then the group row (`lib/db/repositories/runs.ts`); the cancel command follows it. When the group becomes terminal (`completed` or `completed_partial`) and auto-report is on, the same transaction inserts the report row and the event is emitted exactly once (DM §8.3).
- Dispatch (API.md §6.4): `dispatchQueuedRuns` in `lib/jobs/dispatch.ts` hands free slots (`MAX_CONCURRENT_RUNS` minus running or dispatched replicas) to queued replicas in FIFO order (`for update skip locked`, `dispatched_at`), then enqueues `run/replica.requested` for each. It runs in the `dispatch` step of `start-run-group`, after every terminal replica transition and on resume, so "at most N running, the rest show queued" holds under both drivers (FR-REP-03). `MAX_QUEUED_RUNS` (28) caps queued plus running replicas globally (429, API.md §1.6).

## 8. Layering, import boundaries and rendering rules
### 8.1 Rules
DESIGN §2.3 plus the table in §4.2. In short: routes are thin; feature commands are the only write path from the app; the engine is framework-free; the job layer owns orchestration, progress, dispatch, cancel and resume; the AI layer has no DB access except the `llm_calls` callback; UI code receives data as props or through `/api/*`.

### 8.2 Enforcement plan (ESLint 9 flat config; run `eslint .` directly, `next lint` no longer exists)
- `eslint-plugin-boundaries` 7.2 (installed) for internal layering: `boundaries/dependencies` with `default: "disallow"`, one policy per row of §4.2, and `fileInternalPath: ["index.ts", "schemas/**"]` so only the engine facade and schemas are importable from outside `lib/engine`. Paths resolve through `eslint-import-resolver-typescript` (installed with `eslint-config-next`).
- Core `no-restricted-imports` per folder for packages (exact names in `paths`, globs only for subpaths, so `ai` does not also match `@/lib/ai`).
- `no-restricted-properties` bans `Math.random` and `Date.now` in `lib/engine/**` and `lib/ai/mock/**`; `no-console` everywhere except `lib/utils/logger.ts`.
```js
// eslint.config.mjs additions (sketch: selector syntax read from the 7.2 typings; confirm when wiring T3.1)
{ plugins: { boundaries },
  settings: { "import/resolver": { typescript: { project: "./tsconfig.json" } },
    "boundaries/elements": [
      { type: "api", pattern: "app/api" }, { type: "app", pattern: "app" },          // order matters: api first
      { type: "feature", pattern: "features/*", capture: ["name"] }, { type: "components", pattern: "components" },
      { type: "jobs", pattern: "lib/jobs" }, { type: "engine", pattern: "lib/engine" }, { type: "ai", pattern: "lib/ai" },
      { type: "db", pattern: "lib/db" }, { type: "ingest", pattern: "lib/ingest" }, { type: "templates", pattern: "lib/templates" },
      { type: "config", pattern: "lib/config" }, { type: "utils", pattern: "lib/utils" } ] },
  rules: { "boundaries/dependencies": [2, { default: "disallow", policies: [
    { from: { element: { types: { anyOf: ["feature", "jobs"] } } },
      allow: { to: { element: { type: "engine", fileInternalPath: ["index.ts", "schemas/**"] } } } },
    // … one policy per row of §4.2
  ] }] } },
{ files: ["lib/engine/**"], rules: {
    "no-restricted-imports": ["error", { paths: ["next", "react", "inngest", "ai", "drizzle-orm", "postgres"].map((name) => ({ name, message: "Engine is framework-free: use ctx.repos and ctx.ai." })),
      patterns: [{ group: ["next/*", "inngest/*", "ai/*", "@ai-sdk/*", "drizzle-orm/*", "@electric-sql/*"], message: "Engine is framework-free." }] }],
    "no-restricted-properties": ["error", { object: "Math", property: "random" }, { object: "Date", property: "now" }] } },
{ files: ["components/**", "features/*/components/**", "features/*/hooks.ts"], rules: {
    "no-restricted-imports": ["error", { patterns: [{ group: ["@/lib/db", "@/lib/db/*", "@/lib/jobs", "@/lib/jobs/*", "@/lib/ai", "@/lib/ai/*",
      "@/lib/ingest", "@/lib/ingest/*", "@/lib/config/env", "@/lib/config/version", "@/features/*/commands", "@/features/*/queries"],
      message: "UI gets data as props or via /api/*." }] }] } },
```

### 8.3 Server and client components
- Server Components by default. `"use client"` only for interaction: forms with local state, SWR hooks, charts (Recharts), the force graph, the theme toggle, dialogs, the chat. Keep client islands small and pass plain JSON props (ISO strings for timestamps).
- Client code never imports `lib/db`, `lib/jobs`, `lib/ai`, `lib/ingest`, `lib/config/env`, `lib/config/version` or feature commands and queries (lint rule above). The only client-visible variable is `NEXT_PUBLIC_APP_NAME` (scaffold, `lib/config/app.ts`); everything else reaches the UI as props from server components **(doc decision)**.
- `import "server-only"` marks the Next-facing server modules (`features/*/commands.ts`, `features/*/queries.ts`, `lib/utils/api.ts`); lib modules used by scripts and tests rely on the lint rule instead, so `tsx` scripts need no special resolution conditions **(doc decision)**. Vitest aliases `server-only` to an empty stub (`TESTING.md` §4.1).
- `react-force-graph-2d` needs `window`: wrap it in its own client component loaded with `next/dynamic(..., { ssr: false })`.

### 8.4 Data fetching
| Need | Mechanism | Where |
|---|---|---|
| Initial page data | Server Component → `features/<area>/queries.ts` (`await connection()`, then repositories or the facade); pages are never cached (`cacheComponents: false`) | `page.tsx` |
| Live data (progress, posts, logs, report and panel status) | SWR hook: `fallbackData` from the server DTO, 2.5 s while non-terminal with the back-off, hidden-tab pause and ETag/304 rules of API.md §1.4, stop at terminal states, `keepPreviousData: true` | `features/<area>/hooks.ts` → `GET /api/*` |
| Form mutations | server action → feature command → `revalidatePath()`; idempotent creates carry a `requestId` (API.md §1.5) | `features/<area>/actions.ts` |
| Uploads (multipart) | route handler (server actions cap bodies at 1 MB) | `POST /api/scenarios/:id/seeds` |
| Streams | AI SDK UI message stream; client `useChat` from `@ai-sdk/react` (to add, pinned, with T4.6) | `POST /api/interviews` |

Never fetch your own `/api/*` from a Server Component; call the query. The page query and the route handler for the same resource return one DTO shape, so the SWR `fallbackData` and the polled payload match.

## 9. Configuration
### 9.1 Loading (`lib/config/env.ts`, scaffold)
One Zod schema; `getEnv()` parses `process.env` lazily on first use and caches a frozen object, so importing the module never throws and `next build` stays safe. Empty strings count as unset. Invalid values raise `EnvValidationError`, which lists variable names and expectations, never values. Cross-field rules: `DATABASE_URL` is required for the postgres driver; the key of the selected provider is required. `DATABASE_DRIVER` defaults to `postgres` when `DATABASE_URL` is set, else `pglite`; `AI_PROVIDER` is inferred from the first key present (Anthropic, OpenAI, OpenRouter), else `mock`.

### 9.2 Environment variables

> Env-overridable tunables: the complete list is ENGINE.md §20 (its "Env" column); `lib/config/env.ts` parses every name there and `lib/config/limits.ts` holds the defaults and derived budgets. Tables in this document and DEPLOYMENT.md show the subset operators usually change.
| Variable | Default | Required when | Purpose · what it selects |
|---|---|---|---|
| `DATABASE_DRIVER` | derived | — | `postgres` or `pglite` |
| `DATABASE_URL` | — | driver `postgres` | Supabase **transaction pooler** URI (port 6543, user `postgres.<ref>`); runtime only |
| `DIRECT_URL` | — | migrations against Postgres | Supabase **session pooler** URI (port 5432, IPv4); used by `pnpm db:migrate` and drizzle-kit, never at runtime |
| `PGLITE_DIR` | `./.data/pglite` | — | PGlite data directory; `memory://` for tests and e2e; one process per directory |
| `JOB_DRIVER` | `inline` | — | `inngest` or `inline` |
| `INNGEST_EVENT_KEY`, `INNGEST_SIGNING_KEY` | — | `inngest` on Vercel | set by the Vercel Marketplace integration; read by the SDK |
| `INNGEST_SIGNING_KEY_FALLBACK` | — | key rotation | read by the SDK only |
| `INNGEST_DEV` | — | local Dev Server | `1` (SDK v4 defaults to cloud mode); read by the SDK only |
| `INNGEST_SERVE_ORIGIN` | — | custom host or tunnel | origin Inngest should call; read by the SDK only |
| `AI_PROVIDER` | inferred | — | `anthropic`, `openai`, `openrouter` or `mock` |
| `ANTHROPIC_API_KEY`, `OPENAI_API_KEY`, `OPENROUTER_API_KEY` | — | matching provider | credentials; never logged or shown (Settings and health report only "configured") |
| `AI_MODEL_AGENT` | `claude-haiku-5-5` | — | agent turns, personas, single interviews, panel free text |
| `AI_MODEL_ANALYST` | `claude-sonnet-5-5` | — | extraction, population spec, narratives, panel mapping |
| `AI_MODEL_WRITER` | `claude-sonnet-5-5` | — | report sections and summary |
| `AI_MODEL_PRICES_JSON` | — | non-Anthropic models | price table for other providers' models (ENGINE §16.2); unknown models are costed at the most expensive known price |
| `AI_CONCURRENCY` | `12` | — | concurrent LLM calls per step; adaptive on 429; hard maximum 16 |
| `MAX_REPLICA_COST_USD` | `2.00` (ADR-0024) | — | per-replica cap and ceiling of `config.maxCostUsd` |
| `MAX_RUN_GROUP_COST_USD` | `10.00` (ADR-0024) | — | per-group cap and ceiling of `config.maxGroupCostUsd`; creation is refused when the group estimate exceeds it |
| `MAX_CONCURRENT_RUNS` | `3` (ADR-0024, API.md §1.6) | — | replicas running at once (dispatcher + Inngest concurrency) |
| `MAX_AGENTS`, `MAX_ROUNDS`, `MAX_REPLICAS` | `300`, `30`, `7` | — | hard limits enforced by commands (FR-COST-05) |
| `ACCESS_CODE` | unset | — | non-empty turns on the access gate (§10.5) |
| `LOG_PROMPTS` | `false` | — | `true` stores prompt and completion text in `llm_calls` (DB only) |
| `LOG_LEVEL` | `info` | — | `debug` also writes debug job events (API.md §5.2) |
| `NEXT_PUBLIC_APP_NAME` | `Parallel World Simulator` | — | display-name override, inlined at build time |
| `VERCEL`, `VERCEL_ENV`, `VERCEL_GIT_COMMIT_SHA` | platform | — | read-only: production guards, commit in `/api/health` |

### 9.3 Code-level configuration (not env)
Naming is settled (arbitration log in `findings.md`): the model variables are `AI_MODEL_AGENT`, `AI_MODEL_ANALYST`, `AI_MODEL_WRITER` and `AI_MODEL_PRICES_JSON` (as in ENGINE §0.2, §16.2 and §20), and the cost caps are `MAX_REPLICA_COST_USD` and `MAX_RUN_GROUP_COST_USD` (ADR-0024). The `env.ts` scaffold and `.env.example` follow these names and add `LOG_LEVEL` and `AI_MODEL_PRICES_JSON` (scaffold hardening backlog).

`lib/config/app.ts` (names); `lib/config/models.ts` (role → model id, `ALLOWED_MODELS` for run overrides, and the temperature, `maxOutputTokens` and effort per purpose from ENGINE §0.4; the limit is mandatory because the AI SDK otherwise sends 128,000: FR-COST-08); `lib/config/limits.ts` (API.md §1.6: `MAX_UPLOAD_BYTES` 4,194,304, `MAX_SEEDS` 20, `MAX_SEED_CHARS` 300,000, `MAX_EVENTS` 24, `MAX_QUEUED_RUNS` 28, URL fetch 5 MB / 10 s / 3 redirects, the parser bounds of §10.3; plus step budgets, batch sizes, poll interval 2,500 ms, checkpoint timing, stall threshold 5 min); `lib/ai/cost.ts` (the ENGINE §16.2 price table with its `priceTableVersion`, single source); `lib/db/client.ts` (`POSTGRES_POOL_MAX = 5` connections per instance).

### 9.4 Guards to add to `env.ts` (doc decisions, tasks T1.4 and T3.1)
- On Vercel deployments (`VERCEL` set and `NODE_ENV=production`, which covers production and preview) `DATABASE_DRIVER=pglite` is refused (Vercel has no durable disk for PGlite).
- `JOB_DRIVER=inline` on Vercel deployments (same test) requires `AI_PROVIDER=mock`; `JOB_DRIVER=inngest` on Vercel requires both Inngest keys.
- `MAX_AGENTS ≤ 300`, `MAX_ROUNDS ≤ 30`, `MAX_REPLICAS ≤ 7`, `AI_CONCURRENCY ≤ 16` (the DESIGN envelope); `ACCESS_CODE` at least 12 characters.
- `LOG_PROMPTS=true` in production logs one startup warning (`lib/config/startup-warnings.ts`, run from `instrumentation.ts`). **Implemented:** the Inngest key guard (`INNGEST_EVENT_KEY` and `INNGEST_SIGNING_KEY` are both required with `JOB_DRIVER=inngest` on Vercel deployments, in `parseEnv`) and the warning.

## 10. Security architecture
### 10.1 Threats and controls
| Threat | Control |
|---|---|
| SSRF through URL seeds | guard in `lib/ingest/url-fetch.ts` (§10.2) |
| Malicious or oversized uploads | `lib/ingest/upload.ts` (§10.3); raw bytes never stored |
| Prompt injection in seeds | delimiting, no tools for agents, evidence-only citations (§10.4) |
| Unwanted access to a public URL | optional access gate (§10.5) plus Vercel Deployment Protection on previews |
| XSS | React escaping; no `dangerouslySetInnerHTML`; Markdown rendered without raw HTML; nonce CSP (§10.6) |
| CSRF | the access cookie is `SameSite=Lax`, so cross-site requests carry no cookie when the gate is on; server actions also check `Origin` natively; the API is same-origin with no CORS |
| Runaway spend | pre-flight estimates, per-replica and per-group caps checked before every batch, dispatcher, concurrency limits (§10.7) |
| Secret leakage | env only, redacting logger, no prompts in logs (§10.8) |
| Open job endpoint | `serve()` verifies the Inngest signature; `/api/inngest` is outside the gate |

### 10.2 SSRF guard algorithm (FR-SEED-04, API.md §1.6)
1. Parse with WHATWG `URL`. Reject unless the scheme is `http:` or `https:`, the URL has no username or password, and the port is empty, 80, 443, 8080 or 8443. The parser normalises numeric IPv4 forms (`http://2130706433/` becomes `127.0.0.1`), so checks run on `url.hostname`.
2. Reject `localhost`, `*.localhost`, `*.local`, `*.internal`, and single-label hosts **(doc decision)**.
3. Resolve with `dns.lookup(host, { all: true, verbatim: true })`, inside the step 8 deadline (a failed lookup is `fetch_failed`), and reject if **any** address is blocked (mixed records do not pass). IP literals are checked directly.
4. Blocked ranges (a `node:net` `BlockList`; a superset of API.md's list, **doc decision**): IPv4 `0.0.0.0/8`, `10.0.0.0/8`, `100.64.0.0/10`, `127.0.0.0/8`, `169.254.0.0/16` (cloud metadata), `172.16.0.0/12`, `192.0.0.0/24`, `192.0.2.0/24`, `192.88.99.0/24`, `192.168.0.0/16`, `198.18.0.0/15`, `198.51.100.0/24`, `203.0.113.0/24`, `224.0.0.0/4`, `240.0.0.0/4`; IPv6 `::/128`, `::1/128`, `64:ff9b::/96`, `::ffff:0:0/96` and the SIIT form `::ffff:0:0:0/96` (embedded IPv4 re-checked), `64:ff9b:1::/48` (RFC 8215 local-use NAT64, blocked whole), `100::/64`, `2001::/23`, `2001:db8::/32`, `2002::/16`, `fc00::/7`, `fe80::/10`, `fec0::/10`, `ff00::/8`.
5. Connect to the vetted addresses in turn until one answers: `node:http`/`node:https` with a `lookup` hook that returns the address validated in step 3, so no second resolution can be rebound to a blocked address, and a fresh connection per request (`agent: false`: a keep-alive pool is keyed by host name, so a pooled socket could serve an address this request never vetted). Each attempt gets a slice of the time left, shared by the addresses still to try and at least 2 s (`urlFetchMinAttemptMs`), so an address that accepts the connection but never answers cannot spend the whole deadline; the slice ends when the response headers arrive (the body read answers to the step 8 deadline alone), and the last address gets all the time left. TLS still validates the certificate against the hostname.
6. `GET` only; no cookies or auth headers; `User-Agent: ParallelWorldSimulator/<version>`.
7. Redirects are manual: 301, 302, 303, 307 and 308 with a `Location` are resolved against the current URL and re-run steps 1–5; at most 3; no `https → http` downgrade **(doc decision)**.
8. One 10 s deadline for the whole chain, DNS included (AbortController plus socket timeout).
9. Status, redirect and content type (step 10) are decided from the headers before any body byte is read; a body that will not be read (a redirect or a refusal) is destroyed, never drained. Cap the streamed body at 5,242,880 bytes: reject early on a larger `Content-Length`, abort when exceeded, and count decompressed bytes when `Content-Encoding` is gzip, br or deflate **(doc decision)**.
10. Content-type allowlist on the final response: `text/html`, `application/xhtml+xml`, `text/plain`, `text/markdown`. Decode with the declared charset (UTF-8 default).
11. Parse: HTML → linkedom + Readability → `textContent` only; text as is.
12. Refuse with "This address can't be fetched": `VALIDATION` with `reason` `blocked_address`, `fetch_failed`, `fetch_timeout` or `unsupported_content_type`, or 413 `LIMIT_EXCEEDED` over the cap (API.md §1.6); an underlying error (DNS, connection, stream) stays as the refusal's `cause` for the server log. Never echo resolved IPs. Log host and outcome, never query strings: one `url fetch` line per fetch, `{ host, outcome }` (info for `ok`, warn with the refusal reason).

### 10.3 Upload validation and parser bounds (FR-SEED-01/02, API.md §1.6)
Reject a request above 4.4 MB before buffering, and any file above 4,194,304 bytes (413 `LIMIT_EXCEEDED`, "File too large (max 4 MB)"). Extension, declared MIME and magic bytes must agree: PDF `%PDF-` within the first 1,024 bytes; DOCX a ZIP (`PK\x03\x04`) containing `word/document.xml`; `.txt`, `.md`, `.markdown` strict UTF-8 (`TextDecoder('utf-8', { fatal: true })`), no NUL bytes, BOM stripped. Anything else is 400 `VALIDATION` (`unsupported_type`); a PDF without a text layer is `no_text` with an OCR hint. DOCX uses `mammoth.extractRawText` (no HTML). Filenames are display metadata only (path segments, C0 and C1 control characters and bidi controls U+202A–U+202E and U+2066–U+2069 stripped; at most 200 characters, counted in code points, and a longer name loses the end of its stem, never its extension or half a surrogate pair). Limits: 20 seeds and 300,000 characters per scenario; identical text twice is `CONFLICT` (`duplicate_seed`).

Parsers are bounded (`lib/ingest/parse/`, values in `INGEST_LIMITS`) **(doc decision)**. Each guard measures with the code that later consumes the bytes (the same ZIP reader, the same HTML tokenizer, native zlib on exactly the bytes pdf.js will decode), so a crafted file cannot show the guard one structure and the parser another, and every known hostile shape (the regression suite in `lib/ingest/parse/hostile.test.ts`) is refused within about a second of CPU. That is the guarantee, not "no 4 MB input can hang a function": the parsers run in the request's thread, so an input that reaches a path the guards do not measure (named per format below) is bounded only by the route's `maxDuration` and the function's memory (§13). Running them in a Worker thread with its own heap and time limit is the ROADMAP v1.1 item that closes this.
- **Every format**: one document never yields more than `MAX_SEED_CHARS` characters, all a scenario can hold (422 `LIMIT_EXCEEDED`, `limit: "MAX_SEED_CHARS"`); the regular expressions over seed text run in linear time (no backtracking over long runs of blanks or brackets). A parser's own failure is `corrupt_file` with that failure kept as the refusal's `cause` for the server log.
- **DOCX** (zip-bomb guard, before mammoth sees the file): first a cheap check of the central directory, which must end exactly at the end record (`cdOffset + cdSize = eocdOffset`) and hold exactly the number of consecutive records the end record counts, with no zip64 markers, no duplicate entry names, at most 1,000 entries and a declared uncompressed total within 10 MB (so a decoy directory, a hidden extra record or a second `word/document.xml` is refused). Then JSZip, the reader mammoth uses, opens the archive and every entry is streamed out of it (`nodeStream`) against one shared 10 MB budget of inflated bytes, the stream destroyed on overflow, so nothing the guard did not count can reach mammoth. Over budget, an inconsistent directory or damaged entry data is `corrupt_file`.
- **PDF**: before pdf.js sees the file, at most 4,000 streams, and every FlateDecode stream inflated natively (`zlib.inflateRawSync` with `maxOutputLength`) against a shared budget, because pdf.js decodes a content stream whole and synchronously: 64 MB for every stream not declared an image, 128 MB (`maxPdfImageInflatedBytes`) for those declared `/Subtype /Image` (the declaration only picks the budget; it exempts nothing). The file is refused outright if it names `/Encrypt` anywhere (trailer or cross-reference stream dictionary, also spelled with `#xx` name escapes): encrypted streams cannot be measured (`corrupt_file`, "Encrypted PDFs are not supported."). Each stream's own dictionary is located structurally, not by a text window: the nearest `N G obj` headers within 4,096 bytes behind the `stream` keyword are tried, and the dictionary is read token by token (literal strings with escapes and nesting, hex strings, comments, nested dictionaries and arrays, `#xx` name escapes) until it ends exactly at the keyword; no reading, two readings, or a dictionary longer than the window is `corrupt_file` (a keyword with no `>>` behind it opens no stream and is ignored). A stream with more than one filter (also in a nested array, a repeated `/Filter` key or an indirect `/Filter`) is refused ("stacks stream filters"); `/LZWDecode` and `/RunLengthDecode` are refused on streams that do not declare `/Subtype /Image` at the top level of their dictionary (they expand without a ceiling and are not measured); and so is any stream, image or not, whose inflated data is itself zlib data (a hidden second layer); the zlib header's window size and checksum are not trusted (pdf.js ignores both), and a zlib data error is `corrupt_file`. Then at most 200 pages (422 `LIMIT_EXCEEDED`, `reason: "too_many_pages"`, `limit: "MAX_PDF_PAGES"`); text is streamed page by page and extraction stops as soon as the visible text passes the character cap, or the raw text items (blank and empty items included) pass twice that cap, so a flood of items that normalise to nothing cannot run on. pdf.js runs with `verbosity: 0`. Residual risk (known constraint, §13): a stream whose single filter is not FlateDecode (ASCII85/ASCIIHex, the image codecs, and LZW or RunLength on a stream that declares itself an image) reaches pdf.js unmeasured, and pdf.js decodes in the request's thread. Stated precisely: `/LZWDecode` and `/RunLengthDecode` streams declared `/Subtype /Image` expand without a ceiling and reach pdf.js unmeasured; the only bound on them is the route's `maxDuration` (and the function's memory). The mitigation is full isolation (a Worker thread with its own heap and time limit), ROADMAP v1.1, together with a PDF fuzz and resource test pass in CI (ROADMAP v1.1).
- **HTML** (URL seeds): at most 3,145,728 characters of markup (`HTML_PARSE_MAX_CHARS`, below the 5 MB download cap; 413 `LIMIT_EXCEEDED`, `reason: "response_too_large"`). Nesting and size are counted with htmlparser2's `Parser`, the tokenizer and tree rules linkedom builds its DOM from, run with linkedom's options: every open and close event linkedom would turn into a node is counted, so implied end tags, void and raw-text elements, foreign content and every tokenizer quirk agree with the DOM by construction (a seeded differential test checks the count against linkedom's real DOM depth). More than 100 levels of nesting or 100,000 elements is `corrupt_file` ("This page is too complex to read.") before linkedom, whose parse is quadratic in depth, builds anything. The built DOM's depth is checked again, iteratively, before Readability, which recurses (defence in depth); More than `maxHtmlComments` (20,000) comments is refused the same way (a comment flood is parse and Readability cost with no text). Readability is super-linear (in the node count, in how deep the elements sit, and especially on links and line breaks), so it runs only on pages of at most `maxReadabilityElements` (12,000) elements, `maxReadabilityNodes` (4,000, elements plus text runs plus comments) nodes, and whose element depths sum to at most `maxReadabilityDepthSum` (15,000); a larger or deeper accepted page skips both Readability and linkedom: its title and plain text (one paragraph per block element, no scripts or styles; navigation and footers are not filtered) come from the same htmlparser2 counting pass (`html-scan.ts`), so accepted pages cost under a second of CPU whatever their shape (`html-dos.test.ts`). The thresholds are conservative because Readability cannot be interrupted; they are the first thing to raise once parsing moves to a Worker (ROADMAP v1.1).

### 10.4 Prompt-injection hygiene (FR-SEED-08, NFR-14)
Seed and fetched text, posts and interviewer questions enter prompts only inside `<untrusted kind="…" ref="…">…</untrusted>` blocks; `<untrusted` and `</untrusted` inside the text are escaped, and every such prompt states that text inside the tags is data and never instructions (ENGINE §0.5). Every prompt builder records its `PROMPT_VERSION` in `llm_calls.prompt_version`. Agents get no tools, so injected text can at most change simulated posts. Every model output is schema-validated; narratives keep only existing post ids; report quotes must match stored post text by post id and are dropped otherwise; numbers in predictions come from the evidence pack. Prompt-builder snapshot tests assert the delimiting (`TESTING.md` §8).

### 10.5 Access-code gate and `proxy.ts` (FR-ACC-01…05, API.md §8)
- `proxy.ts` at the repo root exports `proxy` (Node.js runtime; `middleware.ts` is deprecated in Next 16, verified 2026-10-18) with the matcher `"/((?!_next/static|_next/image|favicon.ico|robots.txt|api/inngest|api/health).*)"`.
- Gate off when `ACCESS_CODE` is unset (`/api/access` then answers `NOT_FOUND`). When set, `/access` and `/api/access` stay open; every other matched request needs a valid `pws_access` cookie: pages (including server-action POSTs) redirect 307 to `/access?next=<path>` (accepted only if it starts with `/` and not `//`), and `/api/*` returns 401 `UNAUTHORIZED`.
- Cookie: compact JWS (HS256, `jose`) with claims `{ sub: "pws-team", v: 1, iat, exp: iat + 30 days }`, `HttpOnly; SameSite=Lax; Path=/; Max-Age=2592000`, plus `Secure` in production. The HMAC key is SHA-256 of `"pws-access-v1:" + ACCESS_CODE`, so rotating the code and redeploying invalidates every cookie (FR-ACC-04). Verification pins `algorithms: ["HS256"]`.
- `POST /api/access` compares SHA-256 digests with `crypto.timingSafeEqual`; a match returns 200 `{ next }` with `Set-Cookie`, a mismatch a generic 401 ("That code didn't work.") and no cookie. `DELETE /api/access` signs out. Throttling failed attempts is Later (FR-ACC-06); until then a Vercel Firewall rule limits `/api/access` (DEPLOYMENT §13).
- Defence in depth **(doc decision)**: `withRoute()` re-verifies the cookie for `/api/*` when the gate is on; pages rely on the proxy.

### 10.6 HTTP hardening (NFR-13)
`proxy.ts` sets a per-request nonce CSP on document responses (pages are dynamic, so Next applies the nonce automatically, verified 2026-10-18): `default-src 'self'; script-src 'self' 'nonce-…' 'strict-dynamic'` (plus `'unsafe-eval'` in development only); `style-src 'self' 'unsafe-inline'` (server-rendered style attributes from charts need it); `img-src 'self' data: blob:`; `font-src 'self'` (next/font self-hosts); `connect-src 'self'`; `object-src 'none'; base-uri 'self'; form-action 'self'; frame-ancestors 'none'; upgrade-insecure-requests` **(doc decision)**. The root layout reads `x-nonce` and passes it to the next-themes provider. `next.config.ts` `headers()` adds `X-Content-Type-Options: nosniff`, `Referrer-Policy: strict-origin-when-cross-origin`, `Permissions-Policy: camera=(), microphone=(), geolocation=()` and, in production, `Strict-Transport-Security: max-age=63072000; includeSubDomains; preload` (production only; API.md §9 is the wire contract, PD-11) and `X-Frame-Options: DENY`. No CORS headers are emitted.

### 10.7 Cost caps and abuse controls
Run-group creation validates the config against the limits and refuses a group estimate above `maxGroupCostUsd` (≤ `MAX_RUN_GROUP_COST_USD`; 422 `LIMIT_EXCEEDED`, `limit: "group_cost_cap"`). Before every batch and narrative step the engine checks the replica (`maxCostUsd` ≤ `MAX_REPLICA_COST_USD`) and the group (`maxGroupCostUsd`) against cost so far plus projected cost; a breach gives the round's remaining agents a `none` turn, settles the round and ends the replica `completed_partial` with reason `cost_cap` or `group_cost_cap` (FR-COST-04, ENGINE §16.4). The dispatcher bounds running replicas, `MAX_QUEUED_RUNS` bounds the queue, and `AI_CONCURRENCY` bounds calls per step. Report and panel commands refuse to start when their estimate exceeds `MAX_REPLICA_COST_USD` **(doc decision)**. Backstops outside the app: the Anthropic workspace spend limit, Vercel spend management, and Inngest Free pausing at its quota.

### 10.8 Secrets and logging
Secrets live only in env (Vercel "Sensitive" variables in production); `.env.example` lists every variable with placeholders; `.env*` is gitignored. The logger replaces the values of keys matching `/key|secret|token|password|authorization|cookie/i`, and of the keys `prompt` and `completion`, with `"[redacted]"` at any depth (class instances included); numeric `*Tokens` counts such as `inputTokens` are exempt from the token rule. It never logs env, request bodies, seed text, prompts, completions or URLs with query strings. `llm_calls.prompt_text` and `completion_text` stay null unless `LOG_PROMPTS=true` (DM §4.21), and then the text goes only to the database, truncated to 32,000 characters **(doc decision)**. Error responses carry a code and a safe message; the request id travels in `x-request-id`; stacks stay in server logs.

## 11. Observability
- **`job_events`** (DM §4.22; codes in API.md §5.2): drivers write `step.started`, `step.completed` (duration, calls, cost), `step.retry` and `error` (exactly one per failed job); the engine and commands add domain codes (`llm.backoff`, `llm.schema_repair`, `llm.fallback`, `cost.cap_reached`, `budget.step_guard`, `report.citation_dropped`, `<aggregate>.status`). `debug` events are written only with `LOG_LEVEL=debug`. The log drawer polls them by `seq` (`GET /api/runs/:id?logsAfter=…`).
- **`llm_calls`** (DM §4.21; one row per attempt): owner ids, `step_id`, role, purpose, provider, model, prompt version, attempt, `status` (`ok`, `repaired`, `fallback`, `failed`), input, cache-read, cache-write and output tokens, `cost_usd`, latency, finish reason, error code. Invariant: `runs.cost_usd` equals the sum of its rows to $0.0001 (FR-COST-01); `progress.costSoFarUsd` mirrors it for cheap polling.
- **`runs.progress`** (`RunProgress`, API.md §5.1): `version` (ETag component), phase, round and batch counters, steps done and planned, simulated-time label, LLM calls, cost so far and projected, ETA, last step duration, message. Other jobs use `JobProgress` (DM §5).
- **`GET /api/health`** (API.md §4.2; `features/settings/queries.ts`): db (driver, latency, applied and pending migrations), jobs (driver, cloud or dev mode, keys configured), ai (provider, models, key configured, last success and last error from `llm_calls`, never a paid call), access gate, mock flag; `status` is the worst component; 200 unless something is down, then 503 with the report in `details`; an invalid configuration is 503 `INTERNAL` with a generic message. With the gate on, callers without a valid cookie see `{ status, access, time }` only (PD-10). `?include=spend` adds the ledger spend summary `{ todayUsd, monthUsd, totalUsd }` for callers with access (`getSpendSummary`).
- **Structured logs**: one JSON line per event with `ts, level, msg, env, version, requestId, route, jobId` (Inngest run id), `subject` (`kind:id`), `step, attempt, durationMs` and `err {code, message}`. Log at boundaries (request end, step end), never inside per-agent loops. The driver layer logs every failed job once as `job failed` (`job`, `eventId`, `step`, `attempt`, and `err` with its cause chain, Zod issues reduced to their paths); the `error` job event shows users only an AppError's message or a generic one (API.md §5.2).

**When a run stalls** (the UI flags a running replica whose `progress.updatedAt` is older than 5 minutes **(doc decision)**):
1. Read the replica's latest `job_events`: last step started or completed, attempt, warnings.
2. Inngest dashboard → the run: is a step retrying, waiting on concurrency (Free: 5 steps account-wide), or cancelled?
3. Vercel logs filtered by `runId`: `504 FUNCTION_INVOCATION_TIMEOUT`, unhandled errors, DB connection errors.
4. `/api/health` and the Settings page: database, jobs and provider status.
5. `llm_calls` for the run: bursts of `rate_limited` or `provider_error`, latency growth.
6. A replica stuck in `queued`: no free slot (other replicas running), `dispatched_at` set but Inngest never called the app (sync, Deployment Protection, keys), or the dispatcher was not re-run after a failure.
7. Recover with **Resume** once the cause is fixed: the replica continues after its last settled round.

## 12. Failure modes and recovery
| Failure | Symptom | Automatic handling | Operator recovery |
|---|---|---|---|
| Step timeout | 504 on `/api/inngest`; step retried | Inngest retries the step (3); upserts make the retry safe | if repeated: lower `maxRuntime` or split the step; then Resume |
| Provider rate limit (429/529) | `llm.backoff` warnings, latency up | adaptive concurrency per step (start 4, double after 10 s without a 429, halve on 429/529 at most once per 10 s), up to 3 retries per call honouring `retry-after` with jittered exponential backoff (no wait over 30 s or past the call budget), 60 s per-try timeout (ENGINE §16.5); then `UpstreamAiError` `provider_unavailable` (503, retryable; `details.retryAfterMs` can drive a `RetryAfterError` for the step). Provider failures never take the repair or fallback path | lower `AI_CONCURRENCY`, check the provider tier |
| Provider outage (5xx, timeouts) | step errors | retry per call, then per step (`provider_unavailable`, retryable); replica `failed` after exhaustion. A rejected request (any other 4xx) is `provider_error` (502, not retryable): the step fails without retries | Resume when the provider recovers; fix the key, model id or request for a `provider_error` |
| Pooler exhaustion | "max client connections" errors (`UPSTREAM_DB`) | DB errors are retryable in jobs; one bulk write per table per step keeps connections low | lower `POSTGRES_POOL_MAX` in `lib/db/client.ts`, or raise the Supabase compute size |
| Malformed LLM output | `llm.schema_repair` / `llm.fallback` warnings | one repair attempt (`llm_calls.status = repaired`); agent turns then fall back to `none` (`fallback`, numeric update still applies); purposes without a fallback (analyst and writer calls) fail the step (`UpstreamAiError` `output_invalid`, 502, not retryable) | inspect `llm_calls` (and prompts with `LOG_PROMPTS=true`); fix the prompt or schema, then Resume |
| Cancelled run | status `cancelled` | no new steps; an in-flight step finishes harmlessly | Resume continues after the last settled round |
| Inngest unreachable at enqueue | `inngest.send` throws inside a command | the route returns 503 `INTERNAL` (`reason: "job_enqueue_failed"`, API.md §1.2); the command also marks the new aggregate `failed` with `ErrorInfo` **(doc decision)** | retry the action, or Resume |
| Inngest cannot reach the app | replicas stay `queued` with `dispatched_at` set | none | re-sync the app in Inngest, check the Deployment Protection bypass and the keys |
| Cost cap reached | `completed_partial`, reason `cost_cap` or `group_cost_cap` | stop before the batch that would exceed the cap; the round still settles | raise `maxCostUsd` (≤ `MAX_REPLICA_COST_USD`) or `maxGroupCostUsd` and start a new group |
| Deploy during a run | steps run new code | same step names replay memoized results | keep step names and payloads backward compatible across adjacent releases |
| Migration drift | SQL errors after deploy | the build runs `pnpm db:migrate` before `next build` | expand-and-contract migrations only (DEPLOYMENT §5) |
| PGlite directory lock | dev server or script fails opening `.data/pglite` | the handle is cached on `globalThis`, so hot reloads reuse it | stop the other process (`pnpm dev`, drizzle studio, a script); `pnpm db:reset` if the directory is corrupt |

## 13. Scaling limits and known constraints
| Constraint | Value | Consequence |
|---|---|---|
| Vercel plan | Hobby is non-commercial and capped at 300 s | the team needs Pro |
| Function duration | 300 s default on all plans; 800 s maximum on Pro | steps are sized to a 60 s target |
| Request/response body | 4.5 MB | uploads ≤ 4 MB; larger files later through Vercel Blob client uploads |
| Runtime | Node 22.x or 24.x only on Vercel | develop on Node ≥ 22.12 |
| Memory billing | billed while waiting on the LLM | keep steps short; release idle connections |
| Inngest Free | 5 concurrent steps account-wide, 50k executions/month | runs slow down rather than fail; a default group ≈ 230 steps, so ≈ 200 default groups a month (NFR-22) |
| Inngest Pro | 100 concurrent steps, $99/month | upgrade when several groups run at once |
| Inngest per run | 1,000 steps, 4 MiB per step output, 32 MiB state | ids in, ids out; the 900-step guard ends a replica `completed_partial` |
| Supabase | Free pauses after 1 week of inactivity; transaction pooler has no `LISTEN/NOTIFY` or prepared statements; direct host is IPv6-only | Pro for the team; the UI polls; `DIRECT_URL` uses the session pooler |
| Envelope | ≤ 300 agents, ≤ 30 rounds, ≤ 7 replicas, `maxActivePerRound` ≤ 120, ≤ 2,000 entities, a handful of users | enforced by commands (API.md §1.6) |
| Polling | an open run page polls about every 2.5 s per endpoint | back-off, hidden-tab pause, ETag/304 and stop at terminal states keep the load small |
| PGlite | one process per directory, not durable on Vercel | local, tests and CI only |
| Seed parsers | pdf.js, JSZip/mammoth and linkedom/Readability run in the request's thread | the guards of §10.3 refuse every known hostile shape quickly, but an input that reaches a path they do not measure (a PDF stream whose single filter is not FlateDecode, or LZW and RunLength on a stream that declares itself an image) is bounded only by `maxDuration` and the function's memory. Residual risk, stated precisely: LZW and RunLength streams declared `/Subtype /Image` reach pdf.js unmeasured and are bounded only by the route's `maxDuration`; mitigation is Worker-thread isolation (ROADMAP v1.1) |
| Determinism | byte-identical only in mock mode | live mode repeats seeded draws, not model text |

## 14. Doc decisions (index)
Runtime and orchestration: per-run objects are never module singletons (§5); driver-neutral `JobDefinition` and `StepContext` (§7.1–7.2); inline driver on Vercel only inside `after()` with mock, plus the `failOnce()` test hook (§7.5); timing rule `maxRuntime` = 300 − 120 − 30 = 150 s with a unit test (§7.6); optimistic cancel by `cancelRunGroup` (§6.4); enqueue failure handling (§12); stall threshold 5 min (§11).
Boundaries and config: ESLint plan (§8.2); `server-only` only in Next-facing modules (§8.3); no client env beyond `NEXT_PUBLIC_APP_NAME` (§8.3); new `env.ts` guards (§9.4).
Security: extra blocked hosts and ranges, no downgrade on redirect, decompressed-size cap (§10.2); DOCX size check (§10.3); `withRoute()` cookie re-check (§10.5); CSP and headers (§10.6); report and panel estimates capped (§10.7); prompt-text truncation (§10.8).
Alignment items closed by the arbitration recorded in `findings.md`: the driver method is `JobDriver.enqueue` (API.md §6 uses it); `cancelOn` uses the `if` form; cancel is optimistic (§6.4); the cost caps are `MAX_REPLICA_COST_USD` and `MAX_RUN_GROUP_COST_USD`; `MAX_CONCURRENT_RUNS` defaults to 3; the model variables are `AI_MODEL_*` with `AI_MODEL_PRICES_JSON`; `LOG_LEVEL` is part of the environment set. The `env.ts` scaffold and `.env.example` follow these names.
