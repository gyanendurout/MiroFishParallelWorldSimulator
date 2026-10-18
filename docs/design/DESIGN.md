# Parallel World Simulator — Design Document

Status: v0.4 (2026-10-18) — APPROVED by the owner for implementation ("Approve and build"). v0.2 added the research deltas; v0.3 the local-database mode and folder skeleton; v0.4 the arbitration of spec conflicts (verdicts, presets, caps, routes, scope items from the PRD).
Source of truth for: product scope, architecture, engine design, data model, API, UI information architecture, harness design.
Derived documents (REQUIREMENTS, ARCHITECTURE, DATA_MODEL, API, ENGINE, UI_DESIGN_SYSTEM, FOLDER_STRUCTURE, plans) MUST stay consistent with this file; when they conflict, fix the derived document.

---

## 0. Understanding summary (confirmed by the owner)

- **What**: an internal web app on Vercel. A teammate types a question (e.g. "How will the pickleball community react to our new paddle at $219?") and adds seed material (PDF/DOCX/TXT/MD, URLs, pasted text). The app extracts a knowledge graph, generates a synthetic population of persona agents with a social graph, runs a multi-round simulation on two simulated platforms (short-post **Feed** and threaded **Forum**) with scheduled interventions, then writes a cited report with charts, supports interviewing agents or panels, and compares variant worlds side by side (e.g. three price points).
- **Why**: cheap, fast, directional forecasts for launches, pricing, messaging and PR scenarios before spending real money.
- **Who**: internal team (JOOLA context), a handful of users, occasional runs, non-engineers.
- **Constraints**: Vercel-deployable; original UI; zero reference-project name/logo/code/interface; built by Opus/Sonnet subagents from MD specs; harness ecosystem for future work; docs sufficient without re-reading code.
- **Non-goals**: public multi-tenant SaaS; posting to real networks; replica of the reference project; guaranteed prediction accuracy.

### Confirmed decisions
| ID | Decision |
|----|----------|
| D1 | Supabase Postgres (via Drizzle ORM) + Inngest for durable jobs, on Vercel |
| D2 | No auth now; optional `ACCESS_CODE` gate (off unless env var set) |
| D3 | Name: **Parallel World Simulator** (package `parallel-world-simulator`, short code PWS), one constant |
| D4 | LLM: Anthropic Claude via Vercel AI SDK provider abstraction; Haiku 5.5 for agent turns, Sonnet 5.5 for analysis/reports; switchable by env |

### Assumptions (stated, not yet contradicted)
- Default run ≈ 80 agents × 16 rounds × 3 replicas, < 10 min wall-clock, well under $1 of LLM spend at Haiku 5.5 list prices ($0.10/$0.50 per MTok); Sonnet-class analysis/report adds ≈ $0.3–0.8. Max supported 300 agents × 30 rounds × 7 replicas.
- Vercel **Pro** is required for a commercial team deployment (Hobby is non-commercial and capped at 300 s per invocation).
- Seed docs are confidential and live only in the team's Supabase project. Uploads ≤ 4 MB/file (Vercel request-body limit 4.5 MB).
- English UI, light + dark themes. Local git with milestone commits; no push from the build session.

---

## 1. Product definition

**One-liner**: *Ask a question about the future of a market, product, message or event. The simulator builds a parallel world of realistic people, lets the conversation play out, and reports what happened and why.*

### 1.1 Primary user journeys
1. **Create a scenario** — pick a template, write the question, add seed material, (optionally) tune population size/segments. → status `draft` → `ingesting` → `ready`.
2. **Build the world** — one click: knowledge extraction → population spec → agents → social graph. Review segments and agents; regenerate if needed.
3. **Run a simulation** — choose rounds, variant label, scheduled events (e.g. Day 1 launch post, Day 3 price reveal, Day 5 competitor reaction). Watch it live: metrics, feed, forum threads, logs, cost.
4. **Read the report** — executive summary, headline predictions with confidence, timeline, segment deep-dives, narratives with quotes, risks, recommendations, methodology. Export Markdown / print-to-PDF.
5. **Interrogate the world** — interview any agent (chat), or run a panel survey (scale, choice, open, or the 4 Van Westendorp price questions → price sensitivity curves).
6. **Compare worlds** — run variants (price ladder, message A/B, with/without influencer seeding) and get a comparison report.

### 1.2 Scenario templates (what else it can do)
| Template | Question shape | Default events | Report emphasis |
|---|---|---|---|
| Launch & pricing | "How will X react to product P at price $Y?" | launch post, price reveal, first reviews | intent, price perception (PSM), objections |
| Message / creative test | "Which positioning lands better: A or B?" | message A posted (variant), message B (variant) | resonance by segment, misreadings |
| PR / crisis response | "If issue Z becomes public, how does sentiment evolve under response R?" | leak/news, brand statement, follow-ups | sentiment trajectory, trust recovery, narratives |
| Competitor move | "What happens if competitor C launches/cuts price?" | competitor action, our response (variant) | share of voice, switching intent |
| Policy / rule change | "How does community react to rule/approval change?" | announcement, clarifications | compliance sentiment, confusion risk |
| Sponsorship / athlete | "Impact of signing athlete A?" | announcement, athlete content | awareness lift, affinity by segment |
| Custom | free-form | none | general |

### 1.2b Built-in example library (demo mode and onboarding)
Three ready-to-run example scenarios on a shared 8-segment pickleball-buyer library (from research R5): (1) premium foam flagship price ladder $199–$333, (2) approval / de-listing shock, (3) value challenger vs incumbent discounting. They run end-to-end in mock mode without an API key.

### 1.3 Success criteria (MVP)
- A non-engineer can go from question to report in one sitting without reading docs.
- Default run completes within 10 minutes on Vercel Pro (within 300 s per function invocation, via step granularity).
- Report contains at least: a verdict (Go / Conditional go / Limited release / No-go) for decision templates, predictions table with confidence bands derived from replicas, trajectory charts, segment analysis, ≥ 10 cited agent quotes validated against stored posts, risks (probability, impact, proximity, recoverability), ranked recommendations, methodology + cost, and a "how this report was built" audit panel.
- Every world and run is reproducible from its stored seed; the same seed in mock mode yields byte-identical results.
- Every LLM call is accounted (tokens, cost) and visible per run.
- Whole pipeline runs with `AI_PROVIDER=mock` for tests and demos with zero API spend.

---

## 2. Architecture

### 2.1 Approaches considered
| | A. Next.js monolith + Inngest driver over a TypeScript engine (**chosen**) | B. Python engine (FastAPI + OASIS/CAMEL) + Next.js UI | C. Next.js + Vercel Workflow DevKit |
|---|---|---|---|
| Deploy | one Vercel project + Supabase + Inngest (all have Vercel integrations) | two deployments (Vercel + Fly/Railway), two languages | one Vercel project + Supabase |
| Long runs | Inngest steps per (round, batch); retries, concurrency, dashboard | native long processes | durable steps, newer API |
| Control over cost/quality | full (own engine, own prompts, cheap models) | framework-dictated loops, heavier per-agent cost | full |
| Risk | must build engine ourselves (bounded, well-understood) | ops complexity, team unfamiliar with Python stack | API churn |
| Harness fit | single TS codebase: easiest for agents to maintain | split codebase, split tests | same as A |

**Decision**: A. The engine is a set of plain async TypeScript functions persisting to Postgres; Inngest is a thin, replaceable driver. A second `InlineDriver` runs the same functions in-process for tests, local demos and CI.

### 2.2 System diagram
```mermaid
flowchart LR
  subgraph Browser
    UI[Next.js App Router UI]
  end
  subgraph Vercel[Vercel project]
    RH[Route handlers /api/*]
    SA[Server actions / RSC]
    ING[/api/inngest serve endpoint]
    ENG[Engine: world-builder, round-engine, metrics, report, interview]
    AI[AI layer: AI SDK + provider registry + mock]
    ING --> ENG
    RH --> ENG
    ENG --> AI
  end
  subgraph External
    INN[(Inngest cloud: queues, retries, step state)]
    PG[(Supabase Postgres)]
    LLM[(Anthropic / OpenAI-compatible API)]
  end
  UI -->|polls status every 2-3 s| RH
  UI --> SA
  RH -->|send event| INN
  INN -->|invoke step| ING
  ENG <--> PG
  AI --> LLM
```

### 2.4 Pinned stack (verified against npm and docs on 2026-10-18; see research note R3)
| Layer | Choice | Version line | Notes |
|---|---|---|---|
| Framework | Next.js App Router | 16.4.x, React 19.3 | `cacheComponents: false` (app is dynamic), no `src/` dir, ESLint 9 flat config, `typescript ^5` (not 7) |
| Styling | Tailwind CSS v4 + shadcn/ui | 4.3.x / shadcn 4.22 (Base UI flavour) | tokens via `@theme`; `next/font/google` |
| AI | Vercel AI SDK + `@ai-sdk/anthropic` (+ `@ai-sdk/openai`) | `ai` 7.x | structured output `generateText({ output: Output.object({ schema }) })`; always set `maxOutputTokens`; `MockLanguageModelV4` from `ai/test`; prompt caching ≥ 512-token prefixes |
| DB | Supabase Postgres via `postgres` (postgres.js) + Drizzle ORM | drizzle-orm 0.45.x, drizzle-kit 0.31.x (stable, not 1.0 RC) | pooler :6543 with `prepare:false`; `DIRECT_URL` for migrations |
| Tests DB | PGlite | 0.5.x | same migrations folder |
| Jobs | Inngest | SDK 4.24.x | triggers in options; `checkpointing.maxRuntime` < route `maxDuration` |
| Validation | Zod | 4.x | shared schemas for DB JSON, API, LLM outputs |
| Charts / graph | Recharts 3.x; react-force-graph-2d (client-only) | | ChartSpec → component mapping |
| Parsing | unpdf 1.9, mammoth 1.13, @mozilla/readability 0.6 + linkedom 0.18 | | all verified in serverless-style Node |
| Tests | Vitest 5.x, Playwright 1.64.x | | Node 22+ locally and on Vercel |

### 2.5 Authoritative folder skeleton (no `src/`; mirrors the layering rules)
```
/                                  repo root (Next.js app + docs + harness)
├── app/                           routes only (thin): layout.tsx, globals.css, page.tsx (dashboard)
│   ├── scenarios/new/page.tsx     wizard
│   ├── scenarios/[id]/page.tsx    scenario hub (tabs)
│   ├── runs/[groupId]/page.tsx    live run group;  runs/[groupId]/interview/page.tsx
│   ├── reports/[id]/page.tsx      report;  settings/page.tsx
│   └── api/                       route handlers: inngest/, health/, scenarios/, seeds/, worlds/, run-groups/, runs/, reports/, interviews/
├── components/
│   ├── ui/                        shadcn primitives (generated, re-themed)
│   ├── layout/                    AppShell, PageHeader, ThemeToggle
│   ├── charts/                    ChartFigure, TrajectoryChart, DistributionChart, ShareOfVoiceChart
│   └── shared/                    StatusPill, CostBadge, EmptyState, ErrorState, ConfirmDialog
├── features/                      one module per area: components/, actions.ts (server actions), hooks.ts, queries.ts
│   ├── scenarios/  seeds/  knowledge/  worlds/  runs/  reports/  interviews/
├── lib/
│   ├── config/                    app.ts (APP_NAME), env.ts (zod-validated), models.ts (role→model), limits.ts
│   ├── db/                        client.ts (postgres | pglite), schema/*.ts, migrations/, repositories/*.ts, test-db.ts
│   ├── ai/                        provider.ts (registry), structured.ts, cost.ts, prompts/*.ts, mock/*.ts
│   ├── engine/                    index.ts facade; knowledge/ population/ agents/ social-graph/ rounds/ metrics/ narratives/ report/ interview/ random.ts schemas/
│   ├── jobs/                      inngest.ts (client), functions/*.ts, drivers/{inngest,inline}.ts, progress.ts
│   ├── ingest/                    parse/{pdf,docx,text,html}.ts, url-fetch.ts (SSRF guard), chunk.ts
│   ├── templates/                 scenario templates, report templates, question bank, example library
│   └── utils/
├── tests/                         integration/ (PGlite + mock pipeline), e2e/ (Playwright); unit tests are colocated as lib/**/*.test.ts
├── docs/                          all specifications (this file, REQUIREMENTS, ARCHITECTURE, DATA_MODEL, API, ENGINE, UI_DESIGN_SYSTEM, …)
├── .claude/                       agents/, skills/, settings.json (harness)
├── scripts/                       db-migrate.ts, seed-examples.ts, smoke-live.ts
└── config files                   next.config.ts, drizzle.config.ts, vitest.config.mts, playwright.config.ts, tsconfig.json, eslint.config.mjs, vercel.json, .env.example, CLAUDE.md, AGENTS.md, README.md
```

### 2.6 Database drivers
`DATABASE_DRIVER=postgres` (Supabase, production) or `pglite` (default when `DATABASE_URL` is unset): the same Drizzle schema and migrations run against an embedded PGlite database stored in `./.data/pglite` for zero-setup local development, demos and tests. Combined with `AI_PROVIDER=mock` and `JOB_DRIVER=inline`, `pnpm dev` works on a fresh clone with no accounts at all.

### 2.3 Layering rules (enforced by lint + review)
- `app/` (routes, pages) → may import `features/`, `components/`, `lib/` — never `engine` internals directly except via `lib/engine/index.ts` facade.
- `lib/engine/**` → pure domain logic + repositories; no Next.js, no Inngest imports.
- `lib/jobs/**` → Inngest functions + `InlineDriver`; orchestrates engine steps; owns progress/cancel semantics.
- `lib/ai/**` → model registry, structured-call helper, cost accounting, mock provider; no DB access except `llm_calls` logging via injected callback.
- `lib/db/**` → Drizzle schema, client, migrations, repositories (query modules per aggregate).
- `lib/ingest/**` → file/URL parsing, SSRF guard, chunking.

---

## 3. Orchestration (Inngest) — the hard constraint on Vercel

Vercel functions (Fluid compute) cap each invocation (300 s default on all plans; 800 s max on Pro). Inngest calls our `/api/inngest` endpoint once **per step**, so every step must finish well within the cap. Design rules: **no step may exceed ~120 s of planned work**; LLM fan-out inside a step is bounded (≤ 16 concurrent calls, ≤ 25 calls per step); the route exports `maxDuration = 300` and the Inngest client sets `checkpointing.maxRuntime` to 150 s (route `maxDuration` 300 − 120 s step budget − 30 s margin, derived in `lib/config/limits.ts`, because a running step continues past `maxRuntime`). Inngest's free plan allows 5 concurrent steps account-wide, so steps inside one run execute **sequentially**; parallelism comes from replicas (separate function invocations) and from in-step LLM concurrency. Vercel Workflows (GA since 2026-04) remains a drop-in alternative behind the same driver interface.

### 3.1 Functions and events
| Event | Function | Steps |
|---|---|---|
| `scenario/extract.requested {scenarioId}` | `extractKnowledge` | `chunk` → `extract-batch-{i}` (≤ 8 chunks each, parallel steps) → `merge-entities` → `finalize` |
| `world/build.requested {scenarioId, worldId}` | `buildWorld` | `population-spec` → `agents-batch-{i}` (10 agents/call, parallel) → `social-graph` → `seed-posts` → `finalize` |
| `run/start.requested {runGroupId}` | `startRunGroup` | fans out one `run/replica.requested` per replica (seed = baseSeed + index) |
| `run/replica.requested {runId}` | `runSimulation` | `init` → for r in rounds: `round-{r}-events` → `round-{r}-batch-{b}` (≤ 20 LLM-active agents each) → `round-{r}-settle` (numeric exposure updates for all agents + metrics) → every 4 rounds and at end `round-{r}-narratives` → `finalize`; when all replicas of the group finish → emits `report/generate.requested` if `autoReport` |
| `report/generate.requested {reportId}` | `generateReport` | `evidence-pack` → `section-{id}` (parallel, writer model) → `summary-and-predictions` → `assemble` |
| `interview/panel.requested {interviewId}` | `runPanel` | `batch-{i}` (≤ 20 agents) → `aggregate` (incl. PSM math) |
| `run/cancel.requested {runId}` | (cancelOn for `runSimulation`) | emitted by `cancelRunGroup` after it has marked unfinished replicas `cancelled` and set `runs.cancel_requested` (also checked at every step boundary; see Cancellation in §3.2) |

### 3.2 Semantics
- **Idempotency**: each step reads its inputs from DB and writes results keyed by `(runId, round, batch)`; re-execution overwrites the same rows (upsert) — safe under Inngest retries.
- **Progress**: every step updates `runs.progress` (phase, round, batch, done/total, eta, cost_so_far) and appends to `job_events` (level, message, data) → UI live log.
- **Cost caps**: before each batch the engine checks `cost_so_far + projected_batch_cost` against the per-replica cap `run.config.maxCostUsd` (≤ `MAX_REPLICA_COST_USD`) and the run-group cap `maxGroupCostUsd` (≤ `MAX_RUN_GROUP_COST_USD`); exceeding either → run `completed_partial` with a reason (`cost_cap` or `group_cost_cap`).
- **Concurrency**: Inngest `concurrency: { limit: MAX_CONCURRENT_RUNS }` keyed on function; per-run LLM concurrency from `AI_CONCURRENCY` (default 12) with 429-aware backoff.
- **Cancellation** (optimistic): `cancelRunGroup` immediately marks every unfinished replica `cancelled` and sets `runs.cancel_requested`; every step also checks the flag at its boundary; the Inngest `cancelOn` (`if: "async.data.runId == event.data.runId"`) stops scheduling further steps. A step already in flight finishes harmlessly and replicas keep their partial data.
- **Failure**: step retries (Inngest default 3 with backoff); after exhaustion the run is `failed` with the error captured; UI offers "Resume" (re-emits event; engine resumes from last completed round because state is in DB).
- **Local dev**: `npx inngest-cli@latest dev` + `pnpm dev`. Tests/CI/demos: `JOB_DRIVER=inline` runs the same step functions sequentially in-process.

---

## 4. Engine design

### 4.1 Knowledge extraction
- Chunk seed text (~3,000 tokens, 200 overlap). Per chunk, analyst model extracts `{entities[], relations[], facts[]}` with types: `person | organization | brand | product | community | place | event | concept | metric | policy`. Each item carries `sourceDocId`, `chunkIndex`, `quote`.
- Merge: normalize names (case/punctuation), alias matching (LLM "same entity?" only for near-duplicates by trigram similarity), salience = log(mentions) × type weight.
- Output: relational graph (`entities`, `relations`, `facts`) rendered as a force graph in the UI; also used to seed named actors and the shared world brief.
- No external graph service (decision): relational storage is enough for ≤ 2k nodes and keeps infra to Supabase only.

### 4.2 Population spec (one analyst call)
Input: question, objective/template, subject (brand/product), world brief (facts), target size N.
Output (Zod-validated):
```ts
PopulationSpec {
  worldBrief: string;                 // shared public facts, 150-300 words
  subject: { name; kind; aliases[] }; // what we measure stance toward
  competitors: string[];
  segments: Segment[];                // 4-8 segments, shares sum to 1
  namedActors: NamedActor[];          // competitor accounts, media, known reviewers (role-played, generic names unless from seeds)
  communities: Community[];           // forum communities (3-6)
}
Segment { id; name; share; description; demographics: {ageRange; regions[]; incomeBand}; psychographics[];
          platforms: {feed: number; forum: number}; baseline: {awareness; sentiment; intent};
          concerns[]; persuasionTriggers[]; influencerShare; priceSensitivity: 1..5 }
```
Guardrails: shares sum≈1, ≥ 1 skeptical/contrarian segment, baseline awareness < 1 unless subject is already public.

### 4.3 Agent generation — attributes first, narrative second (diversity by construction)
1. Deterministic sampler (seeded RNG) assigns each of N agents: segment (by share), age, region, income band, platform mix, **activity tier** (lurker 50% / occasional 30% / regular 15% / heavy 5%, heavy-tailed as on real platforms), influence tier (nano 85% / micro 12% / macro 3%), OCEAN traits (segment prior + noise), price sensitivity, **stubbornness** λ in [0.1, 0.9] (drives numeric opinion updates; replaces weak prompt-only contrarianism), prior brand affinities, experience level, baseline stance (segment baseline + noise, clamped).
2. Agent model, 10 agents per call, receives the fixed attributes and writes: name, handle, bio, voice (tone, verbosity, emoji, slang), interests, "what would change my mind", stance text. The model may NOT change numeric attributes.
3. `system_prompt` is rendered once and stored (used as a cached prefix in every turn).

### 4.4 Social graph (deterministic, seeded)
- Out-degree target ≈ 8–15 (N=60) scaling sub-linearly. Follow probability = homophily (same segment) + preferential attachment (influence tier) + small random. Named actors get followers proportional to role.
- Forum community membership by interests/segment (1–3 communities each).

### 4.5 Round loop (hybrid: LLM for active agents, numeric exposure updates for everyone)
Rounds follow a **round schedule** (simulated hours per round). Presets: `launch-week` (16 rounds, denser on days 1–3: 6h×4, 8h×6, 12h×2, 24h×4 ≈ 8 days) — default; `uniform-12h` (14 rounds = 7 days). The simulated clock starts at 09:00 local on day 1 (never midnight). For round r:
1. **Events**: apply `run_events` scheduled at r (insert narrator/brand/competitor posts; update world variables like `price`).
2. **Activation**: P(active) = tierBase × hoursFactor(round length) × (1 + 0.5·mentionedOrReplied); heavy ≈ 0.9, regular ≈ 0.55, occasional ≈ 0.25, lurker ≈ 0.08 per 12 h; force activity if idle ≥ 6 rounds for non-lurkers; cap at `maxActivePerRound` (budget).
3. **Exposure for all agents** (deterministic, no LLM): each agent's feed = top 8 posts by `score = 0.35·recency + 0.25·log1p(engagement)·influence(author) + 0.25·affinity(follows/segment/community) + 0.15·relevance(subject)`; forum threads ranked by a Reddit-style hot score (log10 of net votes plus an age term where 10× votes ≈ 12.5 h). Exposure records feed the numeric update in step 5 and awareness (exposed to the subject ⇒ aware).
4. **Context per active agent**: persona prefix (cached) · current numeric state + stance text · memory (6 recent exposures + 3 own actions + rolling summary) · the ranked feed plus any replies to the agent · world brief + today's events · action instructions.
4. **Agent turn** (agent model, structured output, ≤ 3 actions):
```ts
AgentTurn { innerThought: string;  // 1 sentence
  actions: ({type:'post'|'reply'|'repost'|'quote'; platform:'feed'|'forum'; community?; targetPostId?; content; sentiment:-1..1; topics[]; mentionsSubject: boolean}
          | {type:'like'|'follow'; targetId} | {type:'none'})[];
  state: { awareness:0..1; sentiment:-1..1; intent:0..1; stanceText; confidence:0..1 };
  memoryNote: string }
```
5. **Hybrid stance update** (Friedkin–Johnsen with a bounded-confidence gate; keeps trajectories measurable and resists LLM drift toward model priors):
   numeric step for every exposed agent: `social = Σ_{j∈seen, |s_j − prev| ≤ ε} w_j·(s_j − prev)`; `fj = (1−λ)·(prev + β·social) + λ·baseline` with λ = stubbornness, β = 0.3, ε = 0.6, w_j ∝ author influence × engagement.
   LLM-active agents blend: `next = clamp(α·llmState + (1−α)·fj)`, α = 0.6; inactive agents take `next = fj`. Applied to sentiment and intent; awareness is monotone non-decreasing once exposed. Both the LLM value and the numeric value are stored for diagnostics.
6. **Apply actions**: insert posts (length caps: feed 280 chars, forum 800), update engagement counters, follows; store the agent's self-tagged sentiment/topics on each post.
7. **Metrics** (`run_rounds.metrics`): awareness rate, sentiment mean/hist (5 bins), intent mean/hist, per-segment versions, share of voice (subject vs competitors by topic tags), posts/replies/reposts counts, virality (reposts per post), top 5 posts, cascade size/depth of top threads, **polarization** (E-I index over segment-crossing interactions), **attention concentration** (Gini of engagement across authors), stance diversity (std) and Δ from baseline.
8. **Narratives** every 4 rounds and at the end (analyst model): ≤ 5 narratives `{title, summary, stance, segmentsDriving[], representativePostIds[], momentum}` + emerging risks.
9. Checks: cancel flag, cost caps (replica and group), round budget.

Defaults: N=80 (20–300), schedule `launch-week` (16 rounds), replicas=3, maxActivePerRound=40, agent model Haiku 5.5 (one agent per call, prefix-cached persona), analyst/writer Sonnet 5.5, concurrency 12 (adaptive on 429). The 5.5 models take no sampling temperature, so agent diversity comes from attributes-first sampling, persona specificity and stubbornness (§4.3), never from temperature. Expected ≈ 450 agent calls per replica ≈ 1.6k in (mostly cached) / 250 out tokens each.

**Run presets** (selectable in the UI and API; custom schedules allowed, 1–30 rounds of 1–48 simulated hours):
| Preset | Agents | Replicas | Schedule | Typical cost (list prices) |
|---|---|---|---|---|
| `quick` | 40 | 1 | `uniform-12h`, 8 rounds | ≈ $0.05 |
| `standard` (default) | 80 | 3 | `launch-week`, 16 rounds | ≈ $0.5–0.9 incl. analysis |
| `thorough` | 150 | 5 | `launch-week-extended`, 20 rounds | ≈ $2.5–4 |

**Caps and limits** (env-overridable): `MAX_REPLICA_COST_USD` 2.00 · `MAX_RUN_GROUP_COST_USD` 10.00 · `MAX_CONCURRENT_RUNS` 3 (counts replicas) · `MAX_AGENTS` 300 · `MAX_ROUNDS` 30 · `MAX_REPLICAS` 7 · seed text 300,000 characters per scenario · 2,000 entities per scenario · 4 MB per file.

**Determinism invariant**: a resumed run must equal an uninterrupted run byte-for-byte in mock mode; every random stream is derived from `(seed, runId, round, purpose, agentId)`, never from a shared sequential generator. Variants share the base seed by default (paired seeds).

### 4.5b Replicas (ensembles) — uncertainty by construction
Research shows single-run LLM simulations are under-dispersed and non-reproducible. A **run group** executes R replicas (default 3, max 7) with seeds `base+i` over the same world and events. Metrics are reported as median with a 10–90% band; comparisons between variants report **relative lift** with bands rather than absolute values. Replica count is a UI slider with a live cost estimate.

### 4.6 Memory
Per agent per run: `recentExposures[≤6]` (post ids + one-line gist), `ownActions[≤3]`, `summary` (≤ 120 words, refreshed every 5 active turns by the agent model, or truncated deterministically in mock mode), `notableInteractions[≤5]` (who replied/quoted me).

### 4.7 Mock provider
`AI_PROVIDER=mock` → schema-driven deterministic generator (seeded) that returns valid `PopulationSpec`, agent profiles, `AgentTurn`s (with plausible drift toward segment baselines), narratives, report sections and interview answers in < 5 ms. Used by unit/integration/e2e tests and the "Try without API key" demo mode.

---

## 5. Report and interview design

### 5.1 Report generation
1. **Evidence pack** (deterministic): run config, variant, round metrics series, per-segment series, narratives, top posts per round (with authors' segments), cascade stats, cost; interviews if any; seed facts (top salience).
2. **Sections** (template-driven; *Launch & Pricing Decision Memo* shown): Verdict (Go / Conditional go / Limited release / No-go) with the evidence table that justifies it · Executive summary · Headline predictions (metric, median, 10–90% band across replicas, confidence, basis) · How the conversation evolved (timeline beats + chart refs) · Segment deep-dive · Price & value perception (PSM curves and a Gabor-Granger demand curve when a panel exists; otherwise simulated intent by price exposure) · Narratives, objections and misinformation risks · Competitive context (share of voice) · Risks (probability, impact, proximity, recoverability) · Recommendations (ranked, expected relative effect, confidence) · Scenario comparison (relative lift between variants) · Methodology, assumptions, limitations, cost — including the mandatory label *"synthetic evidence: directional, best for comparing options, not for absolute market sizing"*.
   The report page also shows a **"How this report was built"** audit panel: evidence-pack statistics, models used, sections, citation-validation results, time and cost.
3. Writer model drafts each section from the evidence pack with a strict citation rule: every quote must reference a `postId` present in the pack (validated post-hoc; unverifiable quotes are dropped). Charts are declared as `ChartSpec` JSON pointing at metric series, rendered client-side (no images).
   **Verdicts and evidence grades**: verdict enum `go | conditional_go | limited_release | no_go`. Evidence is graded E1–E5; all simulator output is E4, so a report with only synthetic evidence is capped at `conditional_go` (its conditions must name the human-validation steps). `go` requires `human_evidence_attached` (post-MVP). Every report and quote card shows its evidence grade. A numeric-only baseline trajectory (shadow state computed without LLM turns) is stored per run and compared in the audit panel.
4. Output stored as `reports.sections` + `reports.predictions`; rendered in an editorial layout; exportable as Markdown; print stylesheet for PDF.

### 5.2 Interviews
- **Single agent chat** (streamed route handler): persona prefix + final state + memory + run brief; conversation stored in `interviews.transcript`.
- **Panel survey** (Inngest): question set with answer types `scale | yesno | choice | open | price_psm | price_gg` (Gabor-Granger ladder); ≤ 20 agents per step; agents always answer in **free text first**, then an analyst-model pass maps each answer to the scale (SSR-style; direct numeric Likert from LLMs is unrealistically peaked); aggregate distributions by segment with quotes; PSM computes OPP/IPP/PMC/PME (convention documented) and Gabor-Granger yields a demand/revenue curve. A built-in **question bank** (PSM, Gabor-Granger, choice, MaxDiff-lite, backlash, approval, anti-sycophancy probes) ships with the templates.

---

## 6. Data model (Postgres, Drizzle) — summary
`scenarios` · `seed_documents` · `entities` · `relations` · `facts` · `worlds` · `agents` · `agent_follows` · `communities` · `run_groups` (variant + replicas + base seed) · `runs` (one per replica, `seed`) · `run_events` · `posts` · `reactions` · `exposures` (agent × round × post ids, compact) · `agent_states` · `run_rounds` · `narratives` · `reports` · `interviews` · `llm_calls` · `job_events`.
Conventions: UUID v7 ids, `created_at`/`updated_at` timestamptz, JSONB for flexible sub-documents validated by Zod at the boundary, enums as Postgres enums, foreign keys with `on delete cascade` from scenario downward, every generative artifact stores its `seed` and `model`. Detailed columns live in `docs/DATA_MODEL.md`.

---

## 7. API surface (route handlers; JSON envelope `{ ok, data, error }`)
- `POST /api/scenarios` · `GET /api/scenarios` · `GET/PATCH/DELETE /api/scenarios/:id`
- `POST /api/scenarios/:id/seeds` (multipart upload | `{url}` | `{text}`) · `DELETE /api/seeds/:id`
- `POST /api/scenarios/:id/extract` → event · `GET /api/scenarios/:id/graph`
- `POST /api/scenarios/:id/worlds` → build event · `GET /api/worlds/:id` (spec, segments, agents page) · `PATCH /api/worlds/:id/spec` (edit segments then rebuild)
- `POST /api/run-groups` `{worldId, variant, config{schedule, replicas, maxActivePerRound, models, maxCostUsd, maxGroupCostUsd}, events[]}` → event · `GET /api/run-groups/:id` (aggregate status, median/band metrics) · `GET /api/runs/:id` (replica status+progress+latest metrics) · `GET /api/runs/:id/rounds` · `GET /api/runs/:id/posts?round&platform&segment&cursor` · `POST /api/run-groups/:id/cancel` · `POST /api/run-groups/:id/resume`
- `POST /api/reports` `{runGroupIds[], template}` → event · `GET /api/reports/:id` · `GET /api/reports/:id/export?format=md`
- `POST /api/interviews` (single: streamed response) · `POST /api/interviews/panel` → event · `GET /api/interviews/:id`
- `GET /api/health` (db, inngest, provider) · `GET/POST/PUT /api/inngest`
Server actions are used for simple mutations from forms; route handlers back polling and uploads.

---

## 8. UI information architecture
| Route | Purpose |
|---|---|
| `/` | Scenario dashboard: cards with status, last run, cost; templates gallery; "New scenario" |
| `/scenarios/new` | 3-step wizard: Question & template → Seeds → Population settings |
| `/scenarios/[id]` | Hub with tabs: Overview · Knowledge (graph + entities) · World (segments, agents) · Runs · Reports · Interviews |
| `/runs/[groupId]` | Live run group: progress header (replicas, round, ETA, cost), metric panels with median + band, replica switcher for the live Feed/Forum, event timeline, log drawer, controls |
| `/reports/[id]` | Editorial report with TOC, charts, cited quotes, export; comparison mode |
| `/runs/[groupId]/interview` | Replica selector (default 0) → agent picker → chat; Panel builder → results. Interviews never mutate agent state. |
| `/settings` | Provider/model status, defaults, cost caps (read-only from env) |

Visual direction (owner gave free rein): **"editorial research lab"** — warm paper light theme with ink typography and a display serif for headings; darker "observatory" surfaces for simulated-world views (graph, live feed). Details in `docs/UI_DESIGN_SYSTEM.md`.

---

## 9. Security and privacy
- No auth by default (D2); `ACCESS_CODE` env turns on a passcode gate (signed cookie via `jose`) in `middleware`/proxy. Document clearly.
- URL ingestion: HTTPS/HTTP only, DNS-resolve and block private/link-local/loopback ranges, manual redirect handling (≤ 3, re-validated), 10 s timeout, 5 MB cap, content-type allowlist.
- Uploads: 4 MB cap, MIME + magic-byte check, text extracted server-side, raw bytes not stored (MVP).
- Prompt-injection hygiene: seed text is data, delimited; agents never execute instructions found in seeds; report writer cites only pack evidence.
- Secrets only in env; `.env.example` documented; no secrets in logs; `llm_calls` stores token counts, never prompts (configurable `LOG_PROMPTS=false`).
- Spend controls: `MAX_REPLICA_COST_USD` (per replica) and `MAX_RUN_GROUP_COST_USD` (per run group), `MAX_CONCURRENT_RUNS`, `MAX_AGENTS`, `MAX_ROUNDS`.

---

## 10. Testing strategy
- **Unit (Vitest)**: samplers (determinism given seed), feed ranking, stance update math, metrics, PSM math, schema validators, prompt builders (snapshot), SSRF guard, chunker.
- **Integration (Vitest + PGlite)**: Drizzle migrations applied to in-memory Postgres; repositories; full pipeline with `AI_PROVIDER=mock` and `JOB_DRIVER=inline`: scenario → extract → world → run (3 rounds, 12 agents) → report → panel.
- **E2E (Playwright)**: against `next dev` with mock provider + inline driver: create scenario, add text seed, build world, run, open report, run interview. Visual checks at 390/768/1280 widths; light and dark.
- **Quality gates**: `pnpm lint`, `pnpm typecheck`, `pnpm test`, `pnpm test:e2e`, `pnpm build`; coverage target 80% on `lib/**`.

---

## 11. Deployment
- Vercel **Pro** project (commercial use; Node 22 or 24 runtime; Fluid compute on), env vars from `.env.example`; `vercel.json` sets `buildCommand: pnpm db:migrate && pnpm build` (migrations against `DIRECT_URL`).
- Supabase: `DATABASE_URL` (transaction pooler, port 6543, `prepare: false`), `DIRECT_URL` (5432) for migrations.
- Inngest: Vercel marketplace integration sets `INNGEST_EVENT_KEY`/`INNGEST_SIGNING_KEY`; app serves `/api/inngest` with `maxDuration = 300`.
- Provider: `AI_PROVIDER=anthropic`, `ANTHROPIC_API_KEY`, model ids per role (`AI_MODEL_AGENT`, `AI_MODEL_ANALYST`, `AI_MODEL_WRITER`; price override `AI_MODEL_PRICES_JSON`).
- Limits and logging: `MAX_REPLICA_COST_USD` (2.00), `MAX_RUN_GROUP_COST_USD` (10.00), `MAX_CONCURRENT_RUNS` (3), `LOG_LEVEL` (`info`); the full variable list is `ARCHITECTURE.md` §9.2.
Full runbook: `docs/DEPLOYMENT.md`.

---

## 12. Harness ecosystem (future enhancements run through agents)
- `CLAUDE.md` (project): mission, map of docs, commands, conventions, definition of done, model routing.
- `AGENTS.md`: tool-agnostic agent instructions mirroring CLAUDE.md.
- `.claude/agents/`: `pws-planner`, `pws-engine-engineer`, `pws-ui-engineer`, `pws-api-engineer`, `pws-test-engineer`, `pws-reviewer`, `pws-docs-keeper`, `pws-release-manager` — each with scoped context pointers.
- `.claude/skills/`: `enhance` (intake → plan → implement → test → docs → memory), `run-local`, `verify`, `deploy-vercel`, `new-scenario-template`, `update-knowledge` (codemaps + graphify + docs).
- `.claude/settings.json`: PostToolUse format/lint/typecheck hooks (repo-local tools), PreToolUse 800-line guard, Stop hook `pnpm typecheck`.
- `docs/`: REQUIREMENTS, ARCHITECTURE, DATA_MODEL, API, ENGINE, UI_DESIGN_SYSTEM, FOLDER_STRUCTURE, CONVENTIONS, TESTING, DEPLOYMENT, HARNESS, ROADMAP, GLOSSARY, DECISIONS/ADR-*, CODEMAPS/, research/, plans/, CHANGELOG.
- `graphify-out/` knowledge graph + `docs/MEMORY.md` as the durable memory index.

---

## 13. Risks and mitigations
| Risk | Mitigation |
|---|---|
| Vercel timeout mid-step | step budget ≤ 120 s, ≤ 25 LLM calls per step, retries, DB checkpoints |
| Provider rate limits (429) | adaptive concurrency, exponential backoff, small batches, cost/latency telemetry |
| Homogeneous or sycophantic agents | attributes-first sampling, persona specificity, stubbornness, contrarian segment, hybrid numeric stance, diversity metrics surfaced in World tab; never temperature (the 5.5 models take none) |
| Hallucinated evidence in reports | citation validation against evidence pack; unverifiable quotes dropped |
| Runaway cost | per-replica and per-group cost caps, global concurrent-replica cap, live cost display, mock mode |
| Supabase pooler quirks | `prepare:false`, short transactions, `DIRECT_URL` for migrations |
| Team unfamiliar with Inngest | `JOB_DRIVER=inline` for local; runbook; health endpoint |

---

## 14. Decision log
| # | Decision | Alternatives | Why |
|---|---|---|---|
| 1 | Next.js App Router monolith, TypeScript strict | Python/FastAPI + OASIS; SvelteKit | one runtime, Vercel-native, team knows Next |
| 2 | Inngest driver over plain engine functions | Vercel Workflow DevKit; Trigger.dev; client ticks | owner choice; mature; steps solve timeouts; replaceable |
| 3 | Supabase Postgres + Drizzle; relational graph | Neon; Neo4j/Zep graph service | team familiarity; fewest services |
| 4 | Vercel AI SDK provider registry, Anthropic default, mock provider | direct SDKs | swapability, structured outputs, testability |
| 5 | Own TS engine inspired by platform-simulation literature | embed OASIS | cost control, single language, Vercel fit |
| 6 | Hybrid stance (LLM + bounded-confidence smoothing) | LLM-only | measurable, stable trajectories |
| 7 | Attributes-first persona sampling | LLM invents everything | diversity, reproducibility (seeded) |
| 8 | Polling (2–3 s) for live views | Supabase Realtime, SSE | simplest on Vercel; upgrade path noted |
| 9 | No auth; optional ACCESS_CODE | accounts | owner choice; one-variable upgrade |
| 10 | Step granularity (round, batch ≤ 20 agents) | one step per round | fits 300 s cap at N=300 |
| 11 | Section-wise report with evidence packs + citation validation | single long prompt | quality, verifiability, step size |
| 12 | PGlite + mock provider + inline driver for tests | Docker Postgres, recorded LLM fixtures | zero-infra CI, deterministic |
| 13 | Editorial research-lab UI direction | dark mission-control; Swiss | readability for long reports, distinctive |
| 14 | Clean-room build: no code, assets, copy or UI from the AGPL-3.0 reference project | fork | licence hygiene (AGPL §13 network clause) and owner mandate |
| 15 | Keep Inngest although Vercel Workflows is GA | switch to Workflows | owner choice; concurrency/throttle controls; driver interface keeps the swap cheap |
| 16 | Replicas (ensembles) as a first-class run-group concept | single run | literature: single runs are under-dispersed; bands + relative lift are the honest readout |
| 17 | Numeric exposure layer (FJ + bounded confidence, stubbornness λ) for all agents, LLM only for active ones | LLM for everyone | 10–400× cheaper, controllable regimes, stable trajectories |
| 18 | Free-text-first panel answers mapped to scales | direct numeric Likert | realistic distributions (SSR evidence) |
| 19 | Pin Drizzle stable 0.45/0.31, `typescript ^5`, `cacheComponents: false`, no `src/` | Drizzle 1.0 RC, TS 7, Cache Components | avoid churn and incompatibilities during the build |
| 20 | Decision-memo report with explicit verdict and risk framing, plus audit panel | prose-only report | decision-readiness for a brand team |
| 21 | PGlite as the zero-setup local/test database driver behind the same Drizzle schema | Docker Postgres; Supabase dev project | fresh clone runs with no accounts; deterministic tests |
| 23 | Four-value verdict enum with E1–E5 evidence grades; synthetic-only reports capped at `conditional_go` | a fifth, softer "go" value for synthetic-only reports | honest framing; simpler UI; `go` unlocks when human evidence can be attached |
| 24 | Run presets quick/standard/thorough with per-replica and per-group cost caps | single default | matches research (150/5/20) without making it the default cost |
| 25 | Worlds are versioned; rebuilding after runs creates a copy | mutate in place | runs stay reproducible and comparable |
| 22 | Unit tests colocated (`*.test.ts`), integration and e2e under `tests/` | all under tests/ | agents find tests next to code; integration needs shared fixtures |

---

## 15. Research closure (v0.2)
All v0.1 open items are closed: stack pinned (§2.4), report structure upgraded beyond the reference (§5.1), simulation defaults aligned with published systems (§4), PSM/Gabor-Granger included in panels (§5.2). Remaining known unknowns, tracked in `docs/ROADMAP.md`: calibration against real outcomes (no public backtests exist for any such system), importing live social-listening data as seeds, interaction-graph visualization, temporal validity on facts.

## 16. Change log
- v0.1 — initial design after understanding lock.
- v0.4 — arbitration: verdict enum + evidence grades (§5.1), run presets/caps/determinism invariant (§4.5), interview route by run group (§8), decisions 23–25. Scope items promoted to MVP by the PRD: custom schedules, library or user-defined segments, world versioning, paired seeds + "Create variant", CSV export of tables, interviews never mutate state, seed/entity caps, security headers, resume determinism.
- v0.3 — approved; added folder skeleton (§2.5), database drivers (§2.6), decisions 21–22.
- v0.2 — research deltas: pinned stack; Inngest v4 step rules; activity tiers + stubbornness; numeric exposure layer; round schedules; replicas with bands; new metrics (E-I, Gini); decision-memo report + audit panel; free-text-first panels with PSM/Gabor-Granger; example-scenario library; Pro plan requirement; decisions 14–20.
