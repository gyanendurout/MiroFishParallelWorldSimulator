# Parallel World Simulator — Folder Structure

Status: **v1.0** (2026-10-18) · Expands the authoritative skeleton in `docs/design/DESIGN.md` §2.5 to file level for the MVP. DESIGN wins on any conflict; when DESIGN's skeleton changes, update this file in the same commit.
Legend in the trees: `[S]` = present in the scaffold today; no mark = expected by the end of the MVP (master plan phases 1–6); `(later)` = optional. File names under a folder are the expected set; add files that fit the folder's purpose, but never a new top-level folder without a DESIGN change.
**(doc decision)** marks a placement DESIGN does not fix; all are listed in §15. Layering and import rules: `ARCHITECTURE.md` §4 and §8.

---

## 1. Principles
- No `src/` directory; the `@/*` path alias maps to the repository root (`tsconfig.json`, `vitest.config.mts`).
- `app/` holds routes only: pages, layouts, route handlers, `fonts.ts`, `globals.css`. No business logic.
- UI code lives in `components/` (shared, presentational) and `features/<area>/` (one module per product area). All non-UI code lives in `lib/`.
- Unit tests sit next to the code (`*.test.ts`); integration tests in `tests/integration/`; e2e specs in `tests/e2e/` (`*.spec.ts`).
- Generated or local-only folders are never edited by hand and never committed: `.next/`, `.data/`, `node_modules/`, `coverage/`, `playwright-report/`, `test-results/`, `graphify-out/cache/`.

## 2. Top level
```
/
├── app/                    routes (pages, layouts, route handlers)                               [S]
├── components/             shared presentational UI (ui, layout, charts, shared)                 [S]
├── features/               one UI module per product area
├── lib/                    config, db, ai, engine, jobs, ingest, templates, utils                [S]
├── tests/                  integration (Vitest + PGlite) and e2e (Playwright)                    [S]
├── scripts/                command-line tools run with tsx or node
├── docs/                   specifications, decisions, plans, codemaps                            [S]
├── public/                 static assets (logo mark, Open Graph image)                           [S]
├── .claude/                harness: agents, skills, settings.json hooks
├── .github/workflows/      CI (ci.yml, nightly.yml)
├── .data/                  local PGlite data, gitignored                                         [S] (created on first run)
├── proxy.ts                CSP nonce + optional ACCESS_CODE gate (Next 16 Proxy, Node.js runtime)
├── next.config.ts          cacheComponents: false set explicitly (the scaffold leaves it unset; Next 17 will flip the default), Tailwind Turbopack loader, security headers()  [S]
├── drizzle.config.ts       schema lib/db/schema/index.ts → lib/db/migrations; DIRECT_URL         [S]
├── vitest.config.mts       unit + integration projects, coverage on lib/**, server-only stub     [S]
├── playwright.config.ts    e2e against next dev (local) or next start (CI), port 3100
├── tsconfig.json           strict, @/* alias, bundler resolution                                 [S]
├── eslint.config.mjs       flat config: next core-web-vitals + typescript + boundaries plan      [S]
├── components.json         shadcn aliases (utils → @/lib/utils, ui → @/components/ui)            [S]
├── vercel.json             installCommand, buildCommand "pnpm db:migrate && pnpm build", regions
├── .env.example            every variable with its default and a comment
├── .nvmrc                  22
├── .prettierrc             Prettier + prettier-plugin-tailwindcss
├── package.json · pnpm-lock.yaml                                                                 [S]
├── CLAUDE.md · AGENTS.md   agent instructions (AGENTS.md also carries the Next.js agent block)   [S] (AGENTS.md)
└── README.md               quick start (replace the create-next-app text)                        [S]
```

## 3. `app/`
```
app/
├── layout.tsx              <html lang="en">, fonts, ThemeProvider (nonce from x-nonce), AppShell, mock banner   [S]
├── fonts.ts                next/font: Newsreader, IBM Plex Sans, JetBrains Mono (UI_DESIGN_SYSTEM §3.7)         [S]
├── globals.css             Tailwind v4 entry, scope tokens, @theme inline, shadcn variable mapping (UI §3.10)   [S]
├── page.tsx                / dashboard: scenario bento, templates gallery, Load examples                       [S] (placeholder)
├── loading.tsx · error.tsx · not-found.tsx · global-error.tsx    app-wide states
├── icon.svg                logo mark (two overlapping rings), replaces favicon.ico                             [S] (favicon.ico)
├── access/page.tsx         passcode form; shown only when ACCESS_CODE is set                     (API.md §8)
├── scenarios/
│   ├── new/page.tsx        3-step wizard: question and template → seeds → population
│   └── [id]/
│       ├── page.tsx        scenario hub; active tab in the URL (?tab=overview|knowledge|world|runs|reports|interviews) (doc decision)
│       └── loading.tsx
├── runs/[groupId]/
│   ├── page.tsx            live run group: progress header, metric panels with bands, Feed/Forum, timeline, log drawer
│   └── interview/page.tsx  agent picker → chat; panel builder → results
├── reports/[id]/page.tsx   editorial report with TOC, charts, quotes, comparison mode, export
├── settings/page.tsx       provider, models, drivers, caps, gate and prompt-logging status (read-only)
├── dev/ui/page.tsx         component gallery for visual checks; notFound() in production (master plan T4.1)
└── api/                    route handlers, one folder per resource (table below)
```

| Route file under `app/api/` | Methods | Purpose (API.md route id) |
|---|---|---|
| `inngest/route.ts` [S] | GET, POST, PUT | Inngest `serve()`; `maxDuration = 300` (R31) |
| `health/route.ts` [S] | GET | health report (R30) |
| `access/route.ts` | POST, DELETE | access-gate sign-in and sign-out (R32) |
| `scenarios/route.ts` | GET, POST | list, create (R1, R2) |
| `scenarios/[id]/route.ts` | GET, PATCH, DELETE | hub data and status polling, edit, delete with cascade (R3–R5) |
| `scenarios/[id]/seeds/route.ts` | POST | multipart file, `{url}` or `{text}`; `maxDuration = 60` (R6) |
| `scenarios/[id]/extract/route.ts` | POST | start (re-)extraction (R8) |
| `scenarios/[id]/graph/route.ts` | GET | knowledge graph (R9) |
| `scenarios/[id]/worlds/route.ts` | POST | build a world (R10) |
| `seeds/[id]/route.ts` | DELETE | remove a seed (R7) |
| `worlds/[id]/route.ts` · `spec/route.ts` · `rebuild/route.ts` | GET · PATCH · POST | world data; edit the spec and rebuild; retry or rebuild (R11–R13) |
| `run-groups/route.ts` · `run-groups/estimate/route.ts` | POST · POST | create and start; cost and time estimate (R14, R15) |
| `run-groups/[id]/route.ts` · `cancel/route.ts` · `resume/route.ts` | GET · POST · POST | group status with bands; cancel; resume (R16–R18) |
| `runs/[id]/route.ts` · `rounds/route.ts` · `posts/route.ts` | GET | replica status, progress and log tail; round metrics; posts (R19–R21) |
| `reports/route.ts` · `reports/[id]/route.ts` · `export/route.ts` · `retry/route.ts` | POST · GET · GET · POST | write, read, Markdown export, retry (R22–R25) |
| `interviews/route.ts` | POST | streamed single-agent chat; `maxDuration = 300` (R26) |
| `interviews/panel/route.ts` · `interviews/[id]/route.ts` · `interviews/[id]/retry/route.ts` | POST · GET · POST | create a panel; read; retry a failed panel (R27–R29) |

Wire contracts for every route live in `API.md`; `maxDuration` is 30 s unless stated. Every handler is wrapped by `withRoute()` from `lib/utils/api.ts` and only parses input and calls a feature command or query.

## 4. `components/`
Placement follows DESIGN §2.5; component names follow `UI_DESIGN_SYSTEM.md` §10.1 (which proposes per-component folders). Mapping **(doc decision)**: UI §10.1 `app-shell/`, `page-header/`, `theme-toggle/` → `layout/`; `status-pill/`, `cost-badge/`, `empty-state/`, `error-state/`, `confirm/`, `observatory/`, `segment/`, `stepper/` → `shared/`.
```
components/
├── ui/                     shadcn primitives (generated with the CLI, re-themed per UI §5.0, no product knowledge)   [S]
│   ├── badge · button · card · dialog · dropdown-menu · input · progress · scroll-area · select · separator          [S]
│   ├── sheet · skeleton · slider · switch · table · tabs · textarea · tooltip   (.tsx)                                [S]
│   └── label · radio-group · popover · toggle-group · sonner   (add when first needed)
├── layout/
│   ├── app-shell.tsx       AppShell: skip link, Masthead, <main id="main">, Toaster, route-change focus
│   ├── masthead.tsx        top bar with double rule, navigation, mobile menu sheet, running cost total
│   ├── page-header.tsx     PageHeader: kicker, question headline, one primary action
│   ├── theme-provider.tsx  next-themes provider ("use client"; attribute="class", storageKey "pws-theme")
│   └── theme-toggle.tsx    ThemeToggle radiogroup: System · Light · Dark
├── charts/
│   ├── chart-figure.tsx    ChartFigure: finding title, subtitle, legend, source line, table twin, summary
│   ├── chart-spec-renderer.tsx   ChartSpec kind → component (UI §7.5)
│   ├── trajectory-chart.tsx · distribution-chart.tsx · share-of-voice-chart.tsx · segment-bar.tsx
│   ├── price-sensitivity-chart.tsx · sentiment-heatmap.tsx · variant-dot-plot.tsx · metric-tile.tsx · sparkline.tsx
│   └── use-chart-colors.ts resolves var(--viz-*) for canvas; re-resolves on theme change
├── shared/
│   ├── status-pill.tsx · cost-badge.tsx · empty-state.tsx · error-state.tsx · confirm-dialog.tsx (inline confirm)
│   ├── observatory-window.tsx   glass surface (data-surface="observatory"), bezel, graticule
│   ├── segment-chip.tsx · agent-avatar.tsx (initials disc) · stepper.tsx · dot-meter.tsx · evidence-badge.tsx · callout.tsx
│   ├── save-file.ts · table-export.tsx   browser download helper (Blob + anchor) and the CSV/Markdown export buttons
│   (system banners: `components/layout/system-banners.tsx`; simulated-time labels: `lib/utils/format.ts`)
└── hooks/                  only hooks generated by shadcn; set components.json "hooks" to "@/components/hooks" (doc decision)
```

`instrumentation.ts` (repository root) is the Next.js server-start hook; it calls `lib/config/startup-warnings.ts` (ARCHITECTURE §9.4). `app/actions/examples.ts` and `app/actions/example-pipeline.ts` compose the features for `tryExampleAction` (features never import each other). `lib/jobs/enqueue.ts` holds `enqueueOrFail` and `enqueueFailure`; `lib/db/repositories/{helpers,health,create-once}.ts` hold JSONB parsing, the health probe and idempotent creates.

## 5. `features/`
Each area has the same shape: `components/` (client or server components), `actions.ts` (`"use server"` form actions returning `ApiResult`), `commands.ts` (server-only use cases shared by actions and route handlers: parse → guards → repository writes → job event → driver, API.md §7), `queries.ts` (server-only reads for pages and GET routes), `hooks.ts` (client SWR hooks), `schemas.ts` (Zod request bodies named as in API.md §3, shared by forms, actions and routes) **(doc decision: file name)**. Omit files an area does not need. `page-data.ts` (worlds, runs, reports, interviews) turns query results into the props a server page passes to its client components (loading, empty and error states are decided there).
```
features/
├── scenarios/
│   ├── components/         scenario-card · template-card · template-gallery · scenario-wizard · wizard-step-*.tsx · scenario-hub-tabs · scenario-overview
│   ├── actions.ts          createScenarioAction, updateScenarioAction, deleteScenarioAction, loadExamplesAction, tryExampleAction, resetExampleAction
│   ├── commands.ts         createScenario, updateScenario, deleteScenario, loadExamples, tryExample, resetExample
│   ├── queries.ts          getDashboard, getScenarioHub
│   ├── hooks.ts            useScenarioStatus (polls while ingesting)
│   └── schemas.ts          CreateScenarioBody, UpdateScenarioBody (API.md §3)
├── seeds/                  components: seed-dropzone · seed-url-form · seed-text-form · seed-list; actions: addTextSeedAction, addUrlSeedAction, deleteSeedAction; commands; hooks: useUploadSeed (files go through the seeds route); schemas
├── knowledge/              components: entity-graph (dynamic import, ssr false) · entity-graph-canvas · entity-detail · entity-list; actions: startExtractionAction; commands: startExtraction; queries: getKnowledgeGraph; hooks: useExtractionStatus
├── worlds/                 components: segment-cards · segment-editor · diversity-stats · agent-table · agent-card · persona-drawer · build-world-button; actions: createWorldAction, updateWorldSpecAction, rebuildWorldAction; commands; queries; hooks: useWorldStatus; schemas: CreateWorldBody
├── runs/ (server files: schemas.ts, plan.ts = config, events and estimate planning shared by R14/R15, commands.ts, queries.ts, actions.ts)   components: run-setup-sheet (variant, schedule, replicas slider, live estimate) · event-scheduler · run-progress-header · metric-panels · live-feed · post-card · thread-sheet · event-timeline · log-drawer · run-controls · replica-switcher; actions: createRunGroupAction, estimateRunGroupAction, cancelRunGroupAction, resumeRunGroupAction, draftVariantAction; commands: createRunGroup, cancelRunGroup, resumeRunGroup; queries: getRunGroupPage; hooks: useRunGroupStatus, useRunStatus, useRunPosts; schemas: CreateRunGroupBody
├── reports/ (server files: schemas.ts, commands.ts, queries.ts, chart-sources.ts = the R23 ChartSources payload, export.ts = R24, actions.ts)   components: report-layout · report-toc · report-section · verdict-card · prediction-table · quote-card · callout · comparison-table · audit-panel · export-actions; actions: createReportAction, retryReportAction; commands; queries: getReport; hooks: useReportStatus; schemas: CreateReportBody
├── interviews/             components: agent-picker · interview-chat · panel-builder · panel-results; actions: createPanelAction, retryPanelAction; commands; queries: getInterviewWorkspace; hooks: useInterviewChat (wraps useChat), usePanelStatus; schemas: CreatePanelBody, ChatTurnBody
└── settings/               components: settings-cards; queries: getSettings (env-derived, secrets shown as configured or missing) (doc decision: area not listed in DESIGN)
```
Name mapping: UI §10.1 `features/world/` → `features/worlds/`; seed components that UI §10.1 places under `features/scenarios/` → `features/seeds/` (DESIGN §2.5 wins).

## 6. `lib/`
```
lib/
├── config/
│   ├── app.ts              APP_NAME (NEXT_PUBLIC_APP_NAME override), APP_SHORT, tagline              [S]
│   ├── env.ts · env.test.ts  Zod-validated env, lazy getEnv(), EnvValidationError                     [S]
│   ├── version.ts          APP_VERSION from package.json (server only)                                 [S]
│   ├── models.ts           role → model id, temperature, maxOutputTokens per purpose
│   └── limits.ts           step budgets, batch sizes, upload/URL caps, seed cap, poll interval, checkpoint timing
├── db/
│   ├── client.ts · client.test.ts   postgres.js (pooler, prepare false, pool 5) or PGlite (auto-migrated, cached on globalThis)  [S]
│   ├── paths.ts            MIGRATIONS_FOLDER                                                           [S]
│   ├── test-db.ts          createTestDb(): isolated in-memory PGlite with the committed migrations     [S]
│   ├── transitions.ts      state machines of DATA_MODEL.md §8 (canTransition, assertTransition, deriveGroupStatus)
│   ├── schema/
│   │   ├── index.ts        barrel re-exporting every schema module (drizzle-kit entry)                [S]
│   │   ├── app-meta.ts     key/value metadata (example seeding), migration smoke table               [S]
│   │   ├── columns.ts      shared column builders (id, timestampMs, createdAt, updatedAt, usd, costCheck, arrays)
│   │   └── <aggregate>.ts  one module per aggregate as named in DATA_MODEL.md §4 (scenarios, seeds, knowledge, worlds, agents, runs, posts, reports, interviews, telemetry), plus enums.ts
│   ├── migrations/         drizzle-kit SQL + meta/_journal.json, committed, never edited after merge  [S] (0000_init.sql, 0001_domain_schema.sql)
│   └── repositories/
│       ├── index.ts        createRepositories(db): one object per aggregate
│       ├── helpers.ts      JSONB parsing (parseForWrite, parseJson), firstOrThrow, chunk, excludedSet, assertSpend
│       └── <aggregate>.ts  query modules: scenarios, seed-documents, knowledge, worlds, agents, run-groups, runs, posts, rounds, narratives, reports, interviews, llm-calls, job-events
├── ai/
│   ├── provider.ts         AI SDK registry (anthropic, openai, openrouter; real clients built lazily) + mock
│   ├── structured.ts       structured call: Output.object, explicit maxOutputTokens, repair retry, 429 backoff, llm_calls callback
│   ├── issues.ts           issue lines of invalid replies (repair prompt; warning events with reply-chosen keys masked) and the isolated warning sink
│   ├── stream.ts           streamed text for interviews (UI message stream)
│   ├── concurrency.ts      adaptive per-step limiter (starts at 4, doubles after 10 s without a 429, halves on 429/529; ENGINE §16.5)
│   ├── cost.ts             model price table and cost math (single source)
│   ├── types.ts            AiClient, CallScope, LlmCallRecord, OnLlmCall
│   ├── prompts/            one builder per purpose (ENGINE §0.4): shared (untrusted blocks) · kg-extract · kg-merge · population-spec · persona-batch · seed-posts ·
│   │                       agent-turn · memory-summary · narratives · report-section · report-summary · interview-chat · panel-answer · panel-map
│   │                       (+ __snapshots__/ for prompt snapshot tests)                               [S] (folder)
│   └── mock/               mockGenerate(purpose, mockContext, rng) routing · generators/<purpose>.ts · phrases.ts (ENGINE §19)   [S] (folder)
├── engine/
│   ├── index.ts            facade: the only entry point for app/, features/ and lib/jobs
│   ├── context.ts          EngineContext type + createEngineContext()
│   ├── random.ts           xoshiro128** seeded by cyrb128, stream keys pws:<seed>:<label>…, distributions (ENGINE §1)
│   ├── schemas/            Zod: strict app schemas + constraint-free LLM schemas (XSchema, XLLMSchema, normalizeX; ENGINE §0.3), dto.ts (API.md §3), progress.ts (RunProgress), index.ts barrel
│   ├── scenarios/          create, update, delete, addSeed (validate → parse → store)                   (doc decision)
│   ├── knowledge/          extract · normalize · merge · salience (ENGINE §0.1, §2)
│   ├── population/         spec prompt · repair · library · templates glue (ENGINE §3)
│   ├── agents/             sample · persona · prefix (ENGINE §4)
│   ├── social-graph/       build · validate · seed-posts (ENGINE §5)
│   ├── runs/               estimate (estimateRunGroup, ENGINE §16.3) · init · gates (cancel, cost, step budget) · finalize · group-status (recomputeGroupStatus, DM §8.3)   (doc decision)
│   ├── rounds/             schedule · events · activation · feed · turn · opinion · apply · memory · budget (ENGINE §6–§12)
│   ├── metrics/            round · aggregate (median, 10–90% band) · lift (ENGINE §13, §15)
│   ├── narratives/         narratives step (ENGINE §14)
│   ├── report/             evidence · sections · verdict · citations · markdown (ENGINE §17)
│   ├── interview/          chat · panel · psm · gabor-granger · maxdiff (ENGINE §18)
│   └── examples/           load (idempotent by example key, FR-EX-05)                                   (doc decision)
├── jobs/
│   ├── inngest.ts          Inngest client: id parallel-world-simulator, checkpointing.maxRuntime 150s   [S]
│   ├── driver.ts           JobDriver, StepContext, JobDefinition contract + getJobDriver() (re-exported from runtime.ts)
│   ├── serve-options.ts    serve options for /api/inngest: unauthenticated sync off, pinned production serve origin (Phase 5)
│   ├── runtime.ts          getJobDriver() / resetJobDriver(): the process-wide driver for JOB_DRIVER, cached on globalThis
│   ├── events.ts           event payload schemas and deterministic event ids (API.md §6.1)
│   ├── dispatch.ts         dispatchQueuedRuns: FIFO slots up to MAX_CONCURRENT_RUNS (API.md §6.4)
│   ├── progress.ts         ProgressReporter (RunProgress, JobProgress), job_events writer, assertNotCancelled
│   ├── failure.ts          the driver layer's single `error` job event per failed job and onFailure's { code, message }
│   ├── control.ts          cancelGroupJobs / resumeGroupJobs: the engine's cancel and resume, then cancel signals and the dispatcher
│   ├── functions/
│   │   ├── index.ts        jobDefinitions (driver-neutral), createJobEngine, jobRuntime and functions (Inngest adapters for the route)
│   │   ├── steps.ts        engine steps inside driver steps: JobEngine, engineStep/engineSteps (step deadline, warning sink, events and progress)
│   │   └── extract-knowledge.ts · build-world.ts · start-run-group.ts · run-simulation.ts · generate-report.ts · run-panel.ts
│   └── drivers/
│       ├── inngest.ts      toInngestFunction(definition), InngestDriver
│       └── inline.ts       InlineDriver: FIFO, one attempt per step (API.md §6.5), drain(), failOnce() for tests
├── ingest/
│   ├── parse/              index.ts (dispatch) · pdf.ts (unpdf) · docx.ts (mammoth raw text) · markdown.ts (front matter and images dropped) · text.ts · html.ts (linkedom + Readability)   [S] (folder)
│   ├── detect.ts           upload type detection: extension, declared MIME and magic bytes must agree
│   ├── url-fetch.ts        SSRF-guarded fetch (ARCHITECTURE §10.2)
│   ├── ip-policy.ts        node:net BlockList of disallowed IPv4 and IPv6 ranges
│   ├── upload.ts           size cap and file-name sanitising, then detect.ts (validateUpload)
│   └── chunk.ts            ~3,000-token chunks with 200-token overlap
├── templates/
│   ├── index.ts · scenario-templates.ts (7) · report-templates.ts (5) · question-bank.ts · example-library.ts (8 segments + actor overlay, ENGINE §3.4)
│   ├── round-schedules.ts  presets launch-week and uniform-12h (data; logic in engine/rounds/schedule)
│   └── examples/           premium-price-ladder.ts · approval-shock.ts · value-challenger.ts (+ seed texts)
└── utils/
    ├── index.ts            exports cn only (shadcn "utils" alias); never add exports here           [S]
    ├── errors.ts           AppError hierarchy and error codes (CONVENTIONS §4)
    ├── result.ts           Result<T, E>, ok(), err()
    ├── api.ts              ApiResult envelope helpers (ok(), toErrorResponse()), withRoute(), runAction() (access re-check) (server only)
    ├── csv.ts              RFC 4180 CSV with the formula-injection guard shared with the browser export (R24)
    ├── etag.ts · pagination.ts · iso.ts · objects.ts   weak ETags and 304s · opaque cursors and Page<T> · ISO strings · defined-only merges (polled routes, API.md §1.3–§1.4)
    ├── routes.ts           typed in-app path builders (`/scenarios/<id>?tab=…`) so links and redirects share one source
    ├── access-token.ts     jose HS256 sign and verify for the access cookie
    ├── logger.ts           structured JSON logger with redaction (the only file allowed to use console)
    ├── ids.ts              UUID v7 (uuid package)
    └── format.ts           numbers, currency, percent, simulated time
```

## 7. `tests/`
```
tests/
├── integration/
│   ├── db.test.ts          migrations apply, jsonb and timestamps round-trip, upsert, isolation        [S]
│   ├── setup.ts            env for integration: PGLITE_DIR memory://, JOB_DRIVER inline, no provider keys (mock)
│   ├── helpers/            test-context.ts (EngineContext on createTestDb) · factories.ts · canonical.ts (canonical exports with post refs instead of ids) · route.ts (call handlers with Request) · api-db.ts (`setupApiDatabase`, `holdJobs`, `drainJobs`) · fixtures.ts (`readyScenario`, `readyWorld`, `finishedRunGroup`, `TINY_RUN`) · sse.ts (UI message stream reader)
│   ├── repositories/       <aggregate>.test.ts
│   ├── pipeline.test.ts    the canonical mock pipeline and its invariants (ENGINE §21.2)
│   ├── jobs/               inline-driver.test.ts · inngest-functions.test.ts (@inngest/test) · step-names.test.ts · dispatch.test.ts
│   ├── api/                scenarios · seeds · worlds · run-groups · reports · interviews · health · access (.test.ts)
│   └── runs/               resume.test.ts · retry.test.ts · cost-cap.test.ts · multi-batch.test.ts
├── e2e/
│   ├── journey.spec.ts     create scenario → text seed → build world → run → report → interview
│   ├── examples.spec.ts    all three examples to a finished report (FR-EX-04)
│   ├── visual.spec.ts      390 / 768 / 1280 × light / dark screenshots
│   ├── a11y.spec.ts        axe on every route in both themes
│   ├── access-gate.spec.ts gate on: redirect, 401, sign in, sign out
│   ├── pages/              page objects
│   └── __screenshots__/    baselines (generated on Linux CI only)
├── fixtures/seeds/         sample.pdf · sample.docx · sample.md · sample.txt · article.html · injection.txt · not-a-pdf.pdf
└── stubs/server-only.ts    empty module; Vitest aliases "server-only" to it
```

## 8. `scripts/`
| File | Command | Purpose |
|---|---|---|
| `db-migrate.ts` | `pnpm db:migrate` | apply committed migrations to Postgres over `DIRECT_URL` (always refuses a :6543 URL; on Vercel it fails when PGlite is selected or `DIRECT_URL` is missing); under `DATABASE_DRIVER=pglite` it is a logged no-op, because the PGlite client auto-migrates on first use |
| `db-reset.ts` | `pnpm db:reset` | delete `.data/pglite` (local only; refuses any Postgres URL) **(doc decision)** |
| `seed-examples.ts` | `pnpm seed:examples` | load the three example scenarios (same code as **Load examples**) |
| `smoke-live.ts` | `pnpm smoke:live` | tiny live pipeline with a real key (TESTING §14) |
| `check-tokens.mjs` | `pnpm check:tokens` | validates design tokens in `app/globals.css` (UI §10.4) |

## 9. `docs/`
```
docs/
├── design/DESIGN.md        source of truth                                                               [S]
├── REQUIREMENTS.md · UI_DESIGN_SYSTEM.md                                                                 [S]
├── ARCHITECTURE.md · FOLDER_STRUCTURE.md · CONVENTIONS.md · TESTING.md · DEPLOYMENT.md
├── DATA_MODEL.md · API.md · ENGINE.md · HARNESS.md · ROADMAP.md · GLOSSARY.md · MEMORY.md · HANDOFF.md · CHANGELOG.md
├── DECISIONS/ADR-NNNN-kebab-title.md     one decision per file, numbered, never renumbered
├── CODEMAPS/               generated maps of the code (§14)
├── plans/                  dated implementation plans (2026-10-18-pws-master-plan.md and phase plans)    [S]
└── research/               research notes promoted into the docs set                                       [S] (empty)
```

## 10. Harness and CI
```
.claude/
├── settings.json           PostToolUse format, lint and typecheck on edit; PreToolUse 800-line guard; Stop typecheck
├── agents/                 pws-planner · pws-engine-engineer · pws-ui-engineer · pws-api-engineer · pws-test-engineer · pws-reviewer · pws-docs-keeper · pws-release-manager (.md)
└── skills/                 enhance · run-local · verify · deploy-vercel · new-scenario-template · update-knowledge (each a folder with SKILL.md)
.github/workflows/
├── ci.yml                  pull requests and main: quality, build, e2e (TESTING §12)
└── nightly.yml             cross-browser e2e; live smoke when the API key secret exists
```

## 11. Naming rules
| Thing | Rule | Example |
|---|---|---|
| Files and folders | kebab-case | `run-progress-header.tsx`, `feed-ranking.ts` |
| React components | PascalCase export, one main component per file | `RunProgressHeader` in `run-progress-header.tsx` |
| Hooks | `use` prefix, camelCase | `useRunGroupStatus` |
| Unit tests | colocated `<file>.test.ts(x)` | `lib/engine/rounds/feed-ranking.test.ts` |
| Integration tests | `tests/integration/<area>/<subject>.test.ts` | `tests/integration/runs/resume.test.ts` |
| E2E specs | `tests/e2e/<flow>.spec.ts` **(doc decision: keeps the Vitest and Playwright globs apart)** | `tests/e2e/journey.spec.ts` |
| Route segments | kebab-case, plural resources | `app/api/run-groups/[id]/cancel/route.ts` |
| Dynamic segments | same name at the same level | `[id]` under `scenarios/`, `[groupId]` under `runs/` |
| Zod schemas | `XSchema` value, `X` inferred type; wire variant `XLLMSchema` and bridge `normalizeX` (ENGINE §0.3) | `AgentTurnSchema`, `AgentTurnLLMSchema`, `normalizeAgentTurn` |
| DB tables and columns | snake_case, plural tables | `run_groups.cancel_requested` |
| Drizzle table objects | camelCase plural | `runGroups` |
| Inngest function ids, step names | kebab-case, numbers 1-based and zero-padded (API.md §6.3), stable forever | `run-simulation`, `round-03-batch-01` |
| Events | `area/thing.verb-ed` | `run/replica.requested` |
| Env vars and constants | UPPER_SNAKE_CASE | `MAX_REPLICA_COST_USD`, `POLL_INTERVAL_MS` |
| ADRs | `ADR-NNNN-kebab-title.md` | `ADR-0021-pglite-local-driver.md` |
| Migrations | drizzle-kit generated `NNNN_<name>.sql`, renamed only before merge | `0003_add_narratives.sql` |

## 12. Where do I add…
Every recipe ends with the Definition of Done in `CONVENTIONS.md` §15 (tests first, docs, codemaps, review).
1. **A page route**: create `app/<segment>/page.tsx` (thin: `await params`, call a `features/<area>/queries.ts` loader, render feature components). Add `loading.tsx` if data takes > 300 ms. Add the route to DESIGN §8 and `UI_DESIGN_SYSTEM.md` §6 first if it is new IA, then an e2e step and a visual snapshot.
2. **An API endpoint**: specify it in `API.md`; add the request body schema to `features/<area>/schemas.ts`; put the logic in a command (`features/<area>/commands.ts`) or a query (`queries.ts`); create `app/api/<resource>/route.ts` exporting the method wrapped in `withRoute()`, which only parses and calls it; set `maxDuration` only when the route needs more than 30 s; add `tests/integration/api/<resource>.test.ts`.
3. **A feature module**: `features/<area>/` with only the files it needs (§5); UI files may import `components/`; commands and queries may also use repositories, the job driver and the facade; nothing imports another feature. Shared pieces move to `components/shared/`.
4. **An engine module**: specify the algorithm in `ENGINE.md`; create `lib/engine/<module>/` with an `index.ts` that exports its public functions; write colocated unit tests first; export what app code needs from `lib/engine/index.ts`; new schemas go to `lib/engine/schemas/`.
5. **A job or step**: add the event schema and id rule to `lib/jobs/events.ts` (and `JobEventMap`), API.md §6 and DESIGN §3.1; add `lib/jobs/functions/<id>.ts` and register it in `functions/index.ts`; name steps by ARCHITECTURE §7.7; keep each step within the budget; add an `@inngest/test` test and an inline-driver integration test.
6. **A repository**: `lib/db/repositories/<aggregate>.ts` (functions taking `db` first, returning fresh objects, parsing JSONB with Zod), registered in `repositories/index.ts`; integration test in `tests/integration/repositories/`.
7. **A migration**: update `DATA_MODEL.md`, edit `lib/db/schema/<aggregate>.ts`, run `pnpm db:generate`, review and commit the SQL with the schema change; migrations are additive (expand and contract, DEPLOYMENT §5); `tests/integration/db.test.ts` proves it applies on PGlite.
8. **A chart**: follow `UI_DESIGN_SYSTEM.md` §10.3: add a `kind` to `ChartSpec` (`lib/engine/schemas/chart-spec.ts`), build `components/charts/<name>.tsx` inside `ChartFigure` with a table twin, add it to `chart-spec-renderer.tsx` and the UI §7.5 mapping, add visual snapshots.
9. **A scenario template, report template or example**: data in `lib/templates/` (`scenario-templates.ts`, `report-templates.ts`, `examples/<id>.ts`); every referenced section id must exist (shape test); examples must run end-to-end in mock mode (`tests/e2e/examples.spec.ts`). The `new-scenario-template` skill automates this.
10. **A prompt**: builder in `lib/ai/prompts/<purpose>.ts` (pure function exporting `PROMPT_VERSION`; untrusted text through the `<untrusted>` helper in `shared.ts`, ENGINE §0.5), its `XLLMSchema`, `XSchema` and `normalizeX` in `lib/engine/schemas/`, a mock generator in `lib/ai/mock/generators/<purpose>.ts`, the purpose's temperature and `maxOutputTokens` in `lib/config/models.ts` (ENGINE §0.4), a snapshot test; run the live smoke test before merging.
11. **An environment variable**: add it to the schema in `lib/config/env.ts` (with a default or a cross-field rule), to `.env.example`, to ARCHITECTURE §9.2 and DEPLOYMENT §3, and to the Settings page if users should see it.
12. **A test**: unit next to the file (`*.test.ts`); integration under `tests/integration/<area>/`; e2e under `tests/e2e/` (`*.spec.ts`); fixtures under `tests/fixtures/`. See `TESTING.md`.
13. **An ADR**: `docs/DECISIONS/ADR-NNNN-kebab-title.md` with Context, Decision, Alternatives, Consequences, Status; link it from DESIGN §14 when it changes a DESIGN decision and from the commit body.
14. **A shadcn primitive**: `pnpm dlx shadcn@4.22.0 add <name>` (writes to `components/ui/`), then re-theme per UI §5.0 and note the change in a header comment.

## 13. Size and shape limits
| Limit | Value | Enforcement |
|---|---|---|
| File length | ≤ 800 lines (hard), 200–400 typical | PreToolUse hook blocks larger writes; ESLint `max-lines` 800 (blank lines and comments skipped) |
| Function length | ≤ 50 lines, components included | ESLint `max-lines-per-function` 50; split JSX into subcomponents |
| Nesting depth | ≤ 4 | ESLint `max-depth` 4; prefer early returns |
| Parameters | ≤ 4; pass an object beyond that **(doc decision)** | ESLint `max-params` 4 |
| Exemptions | `components/ui/**` (generated), `lib/db/migrations/**`, data files in `lib/templates/**` (function length only) | per-folder ESLint overrides |

## 14. Codemaps
`docs/CODEMAPS/` is generated after structural changes by the `update-knowledge` skill (codemaps, graphify, docs) or the `pws-docs-keeper` agent; one file per area (`engine`, `ai`, `db`, `jobs`, `ingest`, `api`, `ui`, `templates`) plus `README.md`, written by `node scripts/codemaps.mjs`. Codemaps describe what exists; this file and DESIGN describe what should exist. Hand-edit codemaps only between their `MANUAL:START` and `MANUAL:END` markers.

## 15. Doc decisions in this file
hub tab in the URL; component mapping from UI §10.1 into `layout/` and `shared/`; `components/hooks` alias for shadcn hooks; `features/<area>/schemas.ts` for request schemas; `features/settings/`; `lib/engine/scenarios/`, `runs/` and `examples/`; driver-neutral `functions/index.ts` exporting both definitions and Inngest adapters; `scripts/db-reset.ts`; e2e specs named `*.spec.ts`; `max-params` 4; codemap file names.
