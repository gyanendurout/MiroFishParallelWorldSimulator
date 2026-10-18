# Parallel World Simulator — Master Implementation Plan

> **For Claude:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development to execute this plan task-by-task in this session (fresh subagent per task, code review between tasks). Detailed per-phase plans live next to this file as `2026-10-18-phase-N-*.md`; they follow the writing-plans template (failing test → run → implement → run → commit).

**Goal:** Ship the MVP of Parallel World Simulator (PWS): question + seeds → knowledge graph → synthetic population → multi-round social simulation with replicas → cited decision-memo report, interviews and variant comparison — deployable to Vercel, fully documented, harness-ready.

**Architecture:** Next.js 16 App Router monolith; a plain-TypeScript engine (`lib/engine`) persisting to Postgres via Drizzle (Supabase in prod, PGlite locally/tests); Inngest as a thin durable-job driver with an inline driver for local/tests; Vercel AI SDK 7 provider registry with a deterministic mock provider. Source of truth: `docs/design/DESIGN.md` (v0.3, approved) and the spec set in `docs/`.

**Tech Stack:** Next.js 16.4 / React 19.3 / TypeScript 5 strict / Tailwind v4 + shadcn (Base UI) / `ai` 7 + `@ai-sdk/anthropic` / drizzle-orm 0.45 + postgres.js + PGlite 0.5 / Inngest 4 / Zod 4 / Recharts 3 / react-force-graph-2d / unpdf, mammoth, readability + linkedom / Vitest 5 / Playwright 1.64.

---

## 0. How to read this plan
- **Phases** are ordered by dependency; **tasks** inside a phase are grouped into **lanes** that can run in parallel because they own disjoint folders.
- Every task has: owner lane, files it may touch, dependencies, acceptance criteria, suggested model, and required skills. The detailed phase plan turns each task into 2–5-minute TDD steps with full code.
- **Definition of Done per task**: failing test written first → implementation → `pnpm test` green for the touched scope → `pnpm typecheck` + `pnpm lint` clean → docs touched if behaviour differs from spec → code review by a reviewer subagent → commit with a conventional message.
- **Spec precedence**: `DESIGN.md` > `DATA_MODEL.md` / `API.md` / `ENGINE.md` / `UI_DESIGN_SYSTEM.md` > this plan. If a task reveals a spec gap, fix the spec first (one-line ADR if it is a decision), then continue.

## 1. Lanes and file ownership
| Lane | Owns (exclusive write access) | Reads |
|---|---|---|
| **A — Engine & AI** | `lib/engine/**`, `lib/ai/**`, `lib/templates/**` | `lib/db/repositories`, schemas |
| **B — Data, Jobs, API, Ingest** | `lib/db/**`, `lib/jobs/**`, `lib/ingest/**`, `app/api/**`, `middleware.ts`/proxy, `scripts/**` | engine facade `@/lib/engine` |
| **C — UI** | `app/**` pages/layouts (not `app/api`), `components/**`, `features/**`, `app/globals.css` | API contracts (`docs/API.md`), fixtures |
| **D — Quality & Harness** | `tests/e2e/**`, `.github/**`, `.claude/**`, `CLAUDE.md`, `AGENTS.md`, `docs/HARNESS.md`, `docs/CODEMAPS/**` | everything |

Shared contracts, created first and then changed only via a spec update: `lib/engine/schemas/**` (Zod + types; Lane A owns, created in T1.2), the API envelope/types (`lib/utils/api.ts`, Lane B), the `JobDriver` interface (`lib/jobs/driver.ts`, Lane B), `ChartSpec` (schemas, Lane A).

## 2. Task graph (summary)
```mermaid
flowchart TD
  P0[Phase 0 Scaffold] --> T11[T1.1 DB schema+repos] & T12[T1.2 Zod schemas] & T13[T1.3 AI layer+mock] & T15[T1.5 Ingest] & T16[T1.6 Templates+examples]
  T11 --> T14[T1.4 Job drivers+progress]
  T12 --> T13
  T12 & T13 & T11 --> T21[T2.1 RNG/seeds] --> T22[T2.2 Knowledge extraction] & T23[T2.3 Population spec] 
  T23 --> T24[T2.4 Agents+personas] --> T25[T2.5 Social graph] --> T26[T2.6 Round engine]
  T26 --> T27[T2.7 Metrics+narratives+aggregation] --> T28[T2.8 Caps/cancel/resume]
  T27 --> T29[T2.9 Report engine]
  T26 --> T210[T2.10 Interview engine]
  T14 & T28 & T29 & T210 --> T211[T2.11 Facade + Inngest functions + integration test]
  T11 --> T31[T3.1 API foundation + access gate] --> T32[T3.2 Scenario/seed routes] --> T33[T3.3 World/run/report/interview routes]
  T211 --> T33
  P0 --> T41[T4.1 Theme + shell + shared components] --> T42[T4.2 Dashboard + wizard + seeds] --> T43[T4.3 Scenario hub tabs]
  T43 --> T44[T4.4 Live run page] --> T45[T4.5 Report page] --> T46[T4.6 Interview page] --> T47[T4.7 Settings + demo mode]
  T33 & T47 --> P5[Phase 5 Verification] --> P6[Phase 6 Harness] --> P7[Phase 7 Knowledge map + handoff]
```

## 3. Phases and tasks

### Phase 0 — Scaffold (in progress, separate agent)
Deliverable: pinned stack installed, folder skeleton, env/config, placeholder pages, health route, Inngest serve route with no functions, Vitest/Playwright wired, all gates green. Commit: `chore: scaffold project skeleton`.

### Phase 1 — Foundations (Lanes A/B, parallel)
| ID | Task | Lane | Depends | Acceptance | Model |
|---|---|---|---|---|---|
| T1.1 | Drizzle schema for all tables in `DATA_MODEL.md`, first real migration, repository modules per aggregate (`lib/db/repositories/*.ts`), `test-db.ts` | B | P0 | migration applies on PGlite; CRUD test per repository; indexes present | Opus |
| T1.2 | Zod schemas + TS types (`lib/engine/schemas/`): PopulationSpec, AgentProfile, AgentState, AgentTurn, Exposure, Narrative, RoundMetrics, ChartSpec, ReportSection, EvidencePack, InterviewQuestion/Answer, Progress | A | P0 | parse/repair tests incl. share-sum repair and action validation | Opus |
| T1.3 | AI layer: provider registry, `structuredCall` (AI SDK 7 `Output.object`, `maxOutputTokens`, retries, 429 backoff, concurrency limiter, Anthropic prompt caching), cost table + `llm_calls` recording hook, **deterministic mock provider** per schema | A | T1.2 | mock determinism test; retry test with `MockLanguageModelV4`; cost math test; no network in tests | Opus |
| T1.4 | Job driver abstraction (`JobDriver`), `InlineDriver`, `InngestDriver` + client config (`checkpointing.maxRuntime 240`), progress + `job_events` writer, cancel checks | B | T1.1 | inline driver runs 3 steps and records progress; Inngest function unit test via `@inngest/test` | Opus |
| T1.5 | Ingest: parsers (txt/md/pdf/docx/html), SSRF-guarded URL fetch, chunker | B | P0 | fixture tests per parser; SSRF guard blocks private/loopback/link-local, redirects re-validated; chunk overlap test | Sonnet |
| T1.6 | Templates: 7 scenario templates, 5 report templates, question bank, 8-segment example library + 3 example scenarios, round-schedule presets, model price table | A | T1.2 | shape tests; shares sum to 1; every template references existing section ids | Sonnet |

### Phase 2 — Engine (Lane A; strictly TDD, ENGINE.md is the contract)
| ID | Task | Depends | Acceptance | Model |
|---|---|---|---|---|
| T2.1 | `random.ts`: PRNG + seed derivation + distribution helpers | T1.2 | identical sequences for identical seeds; helper distributions within tolerance | Sonnet |
| T2.2 | Knowledge extraction steps: chunk → extract (structuredCall) → merge/dedupe → salience → persist | T2.1, T1.3, T1.1, T1.5 | mock e2e on a text seed yields entities/relations/facts with provenance; merge dedupes aliases | Opus |
| T2.3 | Population spec generation + validation/repair + template defaults | T2.2 | repaired spec always valid; skeptic segment guaranteed | Opus |
| T2.4 | Agent sampling (attributes-first), persona writing (10/call), system-prompt prefix rendering, persistence | T2.3 | sampler tier proportions ±5% at N=300; numeric attrs never altered by model output; prefix ≥ 512 tokens | Opus |
| T2.5 | Social graph + community membership | T2.4 | degree targets; no isolated non-lurkers; deterministic | Sonnet |
| T2.6 | Round engine: schedules, activation, exposure + feed/forum ranking, agent turn (prompt, call, validation, repair), action application, FJ/bounded-confidence update, memory | T2.5 | unit tests per function with hand-computed cases; one full round in mock mode persists posts/exposures/states | Opus |
| T2.7 | Metrics (incl. E-I, Gini, cascades), narratives step, replica aggregation (median/p10/p90, relative lift) | T2.6 | formula tests vs hand examples; aggregation over 3 fake replicas | Opus |
| T2.8 | Cost caps, cancel/resume semantics, progress/ETA, `completed_partial` | T2.7 | cap stops before overspend; resume continues from last completed round | Sonnet |
| T2.9 | Report engine: evidence pack, section generation per template, verdict rules, citation validation, audit data, Markdown export | T2.7 | invalid quotes dropped; all template sections produced in mock mode; export is valid Markdown | Opus |
| T2.10 | Interview engine: single chat (stream), panel pipeline (free-text → scale mapping), PSM + Gabor-Granger math, question bank wiring | T2.6 | PSM matches worked example; GG curve monotone; panel aggregates by segment | Opus |
| T2.11 | Facade `lib/engine/index.ts`; Inngest functions (`extractKnowledge`, `buildWorld`, `startRunGroup`, `runSimulation`, `generateReport`, `runPanel`) + inline equivalents; **integration test**: full pipeline in mock mode (12 agents × 3 rounds × 2 replicas) | T1.4, T2.8, T2.9, T2.10 | integration test green on PGlite in < 60 s; invariants from ENGINE.md §21 hold | Opus |

### Phase 3 — API (Lane B)
| ID | Task | Depends | Acceptance | Model |
|---|---|---|---|---|
| T3.1 | API foundation: envelope, `AppError`, handler wrapper, zod validation, pagination, `/api/health` complete, optional access-code gate (login route + proxy/middleware) | T1.1 | handler tests via `new Request()`; gate off by default, on when `ACCESS_CODE` set | Sonnet |
| T3.2 | Scenario + seed routes and server actions (CRUD, multipart upload ≤ 4 MB, URL, text, extract trigger, graph endpoint) | T3.1, T1.5, T2.2 | route tests incl. limits and error codes | Opus |
| T3.3 | World, run-group/run, report, interview routes (incl. streaming chat, panel job, export) | T3.2, T2.11 | route tests; polling payload matches `API.md` | Opus |

### Phase 4 — UI (Lane C; `UI_DESIGN_SYSTEM.md` is the contract; load `frontend-design`, `ui-ux-pro-max`, `dataviz` skills)
| ID | Task | Depends | Acceptance | Model |
|---|---|---|---|---|
| T4.1 | Tokens (`@theme`, shadcn vars, light/dark), fonts, AppShell, PageHeader, ThemeToggle, shared components, chart primitives (`ChartFigure`, Trajectory/Distribution/ShareOfVoice) | P0, UI spec | visual check at 390/768/1280 light+dark; a11y contrast; Storybook-free demo route `/dev/ui` (dev only) | Opus |
| T4.2 | Dashboard, templates gallery, New-scenario wizard, seed dropzone/list (fixtures first, then API) | T4.1, T3.2 | e2e: create scenario with text seed | Opus |
| T4.3 | Scenario hub tabs: Overview, Knowledge (force graph + detail), World (segments, agents, persona drawer, diversity), Runs (new run dialog with events/variant/replicas/cost estimate), Reports, Interviews | T4.2, T3.3 | e2e: build world, start run | Opus |
| T4.4 | Live run-group page: progress header, metric tiles/charts with bands, live Feed/Forum with replica switcher and filters, event timeline, log drawer, cancel/resume | T4.3 | e2e: run completes in mock mode and metrics render | Opus |
| T4.5 | Report page: editorial layout, TOC, verdict, predictions table, ChartSpec renderer, quote cards → posts, comparison mode, audit panel, Markdown export, print CSS | T4.4 | e2e: report renders all sections; export downloads | Opus |
| T4.6 | Interview page: agent picker, streamed chat, panel builder, results with distributions and PSM/GG charts | T4.5 | e2e: single chat + panel in mock mode | Sonnet |
| T4.7 | Settings/health page, demo-mode banner, "Try an example" flow from the example library, empty/error states audit | T4.6 | e2e: example scenario runs end-to-end from one click | Sonnet |

### Phase 5 — Verification (Lane D)
Full `pnpm check`; coverage ≥ 80% on `lib/**`; Playwright flows at 3 widths × 2 themes with screenshots; `security-reviewer` pass on ingest/API/gate; `code-reviewer` pass on engine; performance sanity (default mock run < 60 s locally; bundle check); fix cycles until green. Commit per fix.

### Phase 6 — Harness (Lane D)
`CLAUDE.md`, `AGENTS.md`, `.claude/agents/*.md` (pws-planner, pws-engine-engineer, pws-ui-engineer, pws-api-engineer, pws-test-engineer, pws-reviewer, pws-docs-keeper, pws-release-manager), `.claude/skills/*` (enhance, run-local, verify, deploy-vercel, new-scenario-template, update-knowledge), `.claude/settings.json` hooks (format/lint/typecheck on edit using repo-local tools; 800-line guard; Stop typecheck), `.github/workflows/ci.yml`, `docs/HARNESS.md`, `docs/CODEMAPS/*`, then `/security-scan`.

### Phase 7 — Knowledge map and handoff (Lane D)
`/graphify` over the repo → `graphify-out/`; `docs/MEMORY.md` (durable memory index); `docs/HANDOFF.md`; `CHANGELOG.md`; README polish; final `pnpm check` + e2e; `finishing-a-development-branch`.

## 4. Model routing and skills per task type
| Work | Model | Skills to load in the subagent |
|---|---|---|
| Engine, jobs, AI layer, API | Opus 5.5 | `test-driven-development`, `systematic-debugging` when stuck |
| UI pages and components | Opus 5.5 (key pages), Sonnet 5.5 (simpler) | `frontend-design`, `ui-ux-pro-max`, `dataviz`, `test-driven-development` |
| Tests, fixtures, docs, templates | Sonnet 5.5 | `test-driven-development` |
| Code review after each task | Sonnet 5.5 (`code-reviewer`), Opus for engine core | — |
| Security review (ingest, API, gate) | Opus (`security-reviewer`) | — |

## 5. Risks to watch during execution
- AI SDK 7 API drift vs. subagent training data → T1.3 must read `research_notes/.../platform_and_stack_2026.md` §AI SDK first and run against `ai/test` mocks.
- PGlite on Windows file locks → one `PGLITE_DIR` per process; tests use in-memory.
- Inngest free-plan concurrency → steps sequential inside a run; replicas as separate invocations.
- UI lane racing ahead of API → fixtures behind a `USE_FIXTURES` dev flag, removed in T4.7.
- Scope creep → anything not in `REQUIREMENTS.md` MVP goes to `ROADMAP.md`.

## 6. Commit cadence
One commit per task (`feat:`, `test:`, `chore:`, `docs:`), milestone tags after Phase 0, 2, 4, 5, 7. No push from the build session.
