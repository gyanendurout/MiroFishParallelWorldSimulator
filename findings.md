# Findings — Parallel World Simulator

## Environment (2026-10-18)
- Workspace C:\Workspace\MiroFishParallelWorldSimulator is EMPTY (not a git repo yet).
- Tooling: Node 24.18, pnpm 9.15, npm 11, git 2.55, gh 2.97, Python 3.12, uv. No Vercel CLI installed.
- Sibling project C:\Workspace\SaaS_Joola_pulse uses Next.js 14 + Supabase + Tailwind 3 + Playwright (team prior: Supabase familiarity).
- Team context: JOOLA (pickleball / table tennis). Example use-case from user: "how will the market react to our new paddle with prices".
- graphify skill installed at ~/.claude/skills/graphify. No "claude-mem" plugin found; "claude mem" interpreted as Claude Code memory files (CLAUDE.md + memory docs).

## User requirements (verbatim intent, normalized)
1. Understand MiroFish; build an equivalent-capability product deployable to Vercel.
2. Team gives a topic (e.g., new paddle + pricing) -> app simulates and reports. "Imagine what else it can do."
3. Use superpowers skills to plan, develop, test. Deep web research on MiroFish.
4. Original UI; remove all MiroFish logo/references; "in fact don't use its interface".
5. Ask questions if needed. Token check: Fable for planning/hard parts; Opus/Sonnet for building from MD files.
6. End: claude memory + graphify knowledge map; docs (requirements, folder structure, etc.) so future work needs no code re-reading.
7. Harness ecosystem: agent.md files etc. so future enhancements run through the harness from a requirement.

## Research results
### R4 LLM social simulation methods (notes: research_notes/.../llm_social_simulation_methods.md)
- Feed ranking in OASIS: recency x follower count x interest similarity; forum uses Reddit hot score (10x votes = 12.5h recency). Removing recommender or activity schedule breaks dynamics.
- Activity is heavy-tailed (top 10% users ~80% of content). Use 4 activity tiers; lurkers mostly get exposure, rarely post.
- Hybrid designs (HiSim/GASim): LLM for active/core agents; numeric Friedkin-Johnsen + bounded-confidence update for the rest; ~1/400 tokens of pure-LLM, R^2 0.93-0.99 vs FJ fixed points. Pure-LLM agents drift to model priors.
- Personas: sample numeric priors from marginals (quotas), LLM writes bio only. Prompt-only contrarians are weak -> use numeric stubbornness/skepticism parameters. Digital twins are under-dispersed (154/164 outcomes).
- Purchase intent: free-text answer first, then map to Likert (SSR via embeddings reached 90% test-retest). Direct numeric Likert gives unrealistic distributions.
- Validity: good for relative/treatment-effect ranking (91% variance across 70 experiments), weak for absolute reach/intent, price sensitivity, minorities. Report RELATIVE LIFT between variants; run >=3-5 seeds; median + 10-90% bands. Most published sims used a single run (bad).
- MiroFish: built on OASIS; no published backtest; one outside test (1 day, ~25 agents) no better than single LLM call. => Our differentiators: ensembles+bands, hybrid numeric layer, cited evidence, relative comparisons, panel methods (SSR, PSM).
- Cost (Anthropic list 2026-10-18): Haiku 5.5 $0.10/$0.50 per MTok; Sonnet 5.5 $2/$10; Opus 5.5 $4/$20; cache reads 0.1x; Batch API -50% (async only). 150 agents x 20 rounds all-Haiku ~ $0.2-0.3; hybrid with 8% Sonnet core ~ $0.5-0.7. Rate limits not binding at concurrency 16.
- Recommended defaults: 150 agents (60-300), 20 variable-length rounds (~7 days), 1-2 actions per activation from ~8-action menu, memory = 6 exposures + 3 own actions + rolling summary + numeric state, FJ rule with bounded-confidence gate, one agent per call, concurrency 16, prefix caching, >=5 paired seeds.
- Metrics worth adding: polarization (E-I index), attention concentration (Gini), stance delta-bias/diversity.

### R5 Market research methods + paddle market (notes: research_notes/.../market_research_methods_and_paddle_market.md)
- Methods documented with wording/computation/biases: Van Westendorp PSM (two intersection conventions exist -> implement the common OPP/IPP/PMC/PME and state convention), Gabor-Granger (sample-size guidance conflicts: 50/100/200-400 per segment), conjoint, MaxDiff, Bass diffusion, purchase-intent scales, NPS, concept-test norms. Pseudo-code + method-selection matrix in Inferences.
- Decision-ready readout = launch-readiness evidence table + verdict (Go / Conditional go / Limited release / No-go) + risk framed by probability, impact, proximity, recoverability + pricing-method outputs. No public consumer-sports template exists -> we define ours.
- Synthetic respondents: vendor accuracy claims (85-90% test-retest, Spearman 0.90) are self-reported; independent 2026 studies: WTP wrong-signed/upward-biased, variance compression, 10-30 pt subgroup errors. Oetzel & Maiberger (2026-09): fine for early pricing exploration, not a replacement for human data. => Label all outputs "synthetic, directional"; emphasize relative comparisons; show bands.
- Pickleball facts (dated in notes): SFIA 24.3M US players 2025 (7.48M core). Price bands: $40-100 budget, $100-180 mid, $180-300 premium, $300+ pro; 2026 flagships $299.95-$333. USAP: PBCoR 0.43 power limit since 2025-11-01; July 2025 decertifications; a delisting 2026-03-24; 2,100 RPM spin cap for new certs from 2026-10-01. Sentiment drivers: power vs control, foam-core shift, grit durability, core crush, warranty/service, pro deals, price-value backlash.
- Deliverables to reuse: 5 default report templates (full section list for Launch & Pricing Decision Memo), agent-interview question bank (PSM, Gabor-Granger, choice, MaxDiff, backlash, approval, anti-sycophancy probes), 3 seed scenarios on a shared 8-segment library (price ladder $199-$333; approval/de-listing shock; value challenger vs incumbent discounting) with proportions summing to 100%.
- Community Intel MCP (JOOLA social-listening) exists -> roadmap: import real social data as seed material.

### R1 MiroFish product + architecture (notes: research_notes/.../mirofish_product_and_architecture.md, ~97KB, source-read at commit 60757b3c 2026-07-23)
- AGPL-3.0 Flask + Vue 3 + D3 app; v0.1.2 (2026-03-07); 80k stars; last functional commit 2026-07-23; 63 open issues/88 PRs; hosted product only a waitlist. => We are CLEAN-ROOM: no code, assets, copy, or UI reuse; document this in docs/DECISIONS.
- Pipeline: upload PDF/MD/TXT + requirement text -> LLM designs 10 entity types -> Zep Cloud builds graph from 500-char chunks -> one persona per typed node (~200-char bio + ~2,000-char persona) -> LLM drafts sim config -> two independent OASIS worlds (Twitter-like, Reddit-like) in one subprocess -> actions written back into graph -> ReportAgent writes 2-5 markdown sections via ReACT loop w/ graph-search tools -> chat/survey/interview agents (only while subprocess alive).
- Weaknesses to beat: agent count = number of graph entities (not user-settable; 25-161 observed); many generated config knobs (stance, sentiment bias, scheduled events, recency weight, echo-chamber) are never read; no seeded follow graph; clock starts at midnight (12 of 40 rounds near-silent); feed shows only 2-5 posts (Twitter-like) or 5 random of top-100 hot (Reddit-like); one LLM decision per woken agent; report has no citation IDs and no metrics from action logs; no checkpoint/resume; no seeds/reproducibility; no token accounting; interviews break after process exit; no auth, wildcard CORS; Zep free tier exhausted within a few runs.
- Cost/time anchors: ~1,000 LLM calls for 100 agents x 40 rounds (derived); ~0.6 min/round for 100 agents (UI estimate); measured: ~14 RMB demo, ~$1 for a WPP test, ~40 min for 40 rounds/52 agents on Qwen3.5-Plus.
- Validation: maintainers say not calibrated/backtested; WPP one-day test found no added signal; outputs non-reproducible.
### R2 MiroFish console + report anatomy (notes: research_notes/.../mirofish_console_and_report_anatomy.md)
- Console = persistent shell: left knowledge-graph pane, right step workbench, Graph/Split/Workbench switch, "Step n/5". Steps: seed+question -> graph build (ontology, then GraphRAG) -> environment setup (personas, dual-platform config, activation) -> simulation -> report -> deep interaction. Updates via HTTP polling 1.5-3 s (not WebSockets). Graph grows during run as actions become edges (132->341 nodes).
- Report page: left = deliverable (tag/id, title, one-sentence summary, 2-5 collapsible markdown sections with blockquoted evidence and numbered forecast conclusions); right = audit trail (sections, elapsed, tool counts, step list, 10-type event timeline, structured tool results); bottom console strip. NO charts, tables, links, citation IDs or confidence scores. Only viz: D3 v7 force graph. Evidence is soft-linked by text, not IDs. Facts carry valid-from/invalid-at dates.
- Post-report interactions: chat with report agent, chat with a single agent, survey selected agents (demo answers are canned).
- Ideas to adopt in ORIGINAL form: (1) "How this report was built" audit panel (evidence pack stats, sections, models, time, cost, citation validation results); (2) interaction graph of agents during/after a run (reuse force-graph component; roadmap, not MVP-critical); (3) temporal validity on facts (roadmap).
- Confirms our choices: polling, graph viz, steps as a visible pipeline; and our upgrades: charts/tables, citation IDs, confidence bands, metrics from action logs.

### R3 Platform + stack 2026 (notes: research_notes/.../platform_and_stack_2026.md, verified by execution on Node 24)
- Vercel Functions (Fluid): default 300 s all plans; Hobby max 300 s; Pro/Enterprise max 800 s (1,800 s beta). Memory 2 GB default (4 GB Pro). Request/response body cap 4.5 MB. after()/waitUntil bounded by maxDuration (not durable). Cron: Hobby daily only, Pro per-minute. HOBBY IS NON-COMMERCIAL -> team needs Pro.
- Vercel Workflows GA 2026-04-16 (`workflow` 5.2.2); no concurrency/throttle primitive; Hobby 50k events/mo. (Not chosen; driver abstraction keeps it as a swap option.)
- Inngest SDK 4.24.0: triggers inside options object; checkpointing ON by default -> set checkpointing.maxRuntime below route maxDuration; every step must fit host timeout; concurrency/throttle first-class; free plan 50k executions + 5 concurrent steps; native Vercel Marketplace integration.
- Supabase: transaction pooler port 6543 + `prepare:false`; migrations on direct URL. Drizzle stable 0.45.4 / drizzle-kit 0.31.11 (RC 1.0 changes migration layout -> PIN STABLE). PGlite 0.5.10 works with migrate().
- AI SDK 7 (`ai` 7.0.143): Node 22+, ESM-only; structured output = generateText({ output: Output.object({ schema }) }); generateObject deprecated; mocks via MockLanguageModelV4 from 'ai/test'; set maxOutputTokens explicitly (default sends 128k); Anthropic prompt caching min 512 tokens on 5.5 models; model ids claude-haiku-5-5 / claude-sonnet-5-5 / claude-opus-5-5 work with @ai-sdk/anthropic.
- Next.js 16.4.2 + React 19.3; create-next-app --yes: Cache Components ON, @tailwindcss/turbopack (no PostCSS), NO src/, ESLint 9 flat, typescript ^5 (TS 7 breaks typescript-eslint -> keep ^5). Decision: disable cacheComponents for this dynamic app; no src/ dir.
- Parsing: unpdf 1.9.0, mammoth 1.13.0, @mozilla/readability 0.6.0 + linkedom 0.18.13 verified. Avoid pdf-parse (21 MB, stale).
- UI/test: shadcn 4.22.0 (Base UI flavour default, `cn` package), Tailwind 4.3.3, Recharts 3.10.1, Vitest 5.0.5, Playwright 1.64.1, Zod 4.6.7, react-force-graph-2d client-only (dynamic import, ssr:false in a client component).

- => Our differentiators (already in DESIGN): user-set N + seeded reproducible worlds, seeded follow graph, working scheduled events/variants, 8-post ranked feeds + forum hot score, numeric exposure layer for inactive agents, per-round metrics from action logs, ensembles with bands, cited reports with validated quote IDs, token/cost accounting, checkpoint/resume, persistent interviews, optional access gate.


### UI design system (docs/UI_DESIGN_SYSTEM.md, 1,099 lines, Opus)
- Fonts: Newsreader (display + report text), IBM Plex Sans (UI), JetBrains Mono (data). NOTE: scaffold placeholders use Fraunces/Inter -> T4.1 must switch to the spec fonts.
- Four color scopes: paper light, night-edition dark, observatory-in-light, observatory-in-dark. @theme inline maps shadcn vars; Tailwind default palette/type scale removed (bg-slate-*, text-3xl do not compile). Dark blocks screen-only (print = paper).
- Accents: vermilion #c2460d rare (primary action, focus, subject entity, focused variant); steel blue #41668d only for simulated-world elements. No green success state. Sentiment ramp teal<->madder (CVD-safe), 5 stops in oklab. 8 segment "press inks" in computed order.
- Layout: newspaper top bar with double rule, no side rail; asymmetric grids (8/4, 7/5, 9/3); radii by material (4/6/10/14 px).
- Copy: likelihood words carry numbers (likely = 0.66-0.89); confidence High/Moderate/Low; simulated time shown as "Day 7".
- Extra deps required: tw-animate-css, next-themes. Token-check script prototype at scratchpad twcheck/check-published.mjs -> add as scripts/check-tokens.mjs + `pnpm check:tokens` in T4.1. Verify next/font weight config for IBM Plex Sans.

### Research report (reports/Parallel world simulator build research.md, 10.8k words, ~270 citations) - additional implementation-critical facts
- AI SDK 7.0.143 + @ai-sdk/anthropic 4.0.82: renames `system`->`instructions`, `stepCountIs`->`isStepCount`, `onFinish`->`onEnd`; Output.object (generateObject deprecated); sends max_tokens 128000 unless maxOutputTokens set; set structured-output mode explicitly for Haiku and test; request low effort/thinking for agent turns; MockLanguageModelV4. **Anthropic structured outputs reject numeric min/max in JSON schema** -> keep two schema layers: constraint-free `*LLMSchema` for the provider, strict `*Schema` + repair for the app.
- Next.js 16.4.2: `middleware.ts` is now `proxy.ts`; `next lint` removed (run eslint directly); Cache Components ON by default makes `dynamic/revalidate/runtime` exports error -> we disable cacheComponents.
- Inngest 4.24: limits 1,000 steps/run, 4 MiB per step payload, 32 MiB run state; local dev needs INNGEST_DEV=1; Free plan 5 concurrent steps (slower, not failing); Pro ($99) 100 concurrent steps.
- Supabase: transaction pooler (6543) has no LISTEN/NOTIFY (poll tables); direct connection is IPv6-only -> use session pooler on 5432 as DIRECT_URL where IPv4-only; free projects pause after 1 week idle.
- Evidence grading E1-E5: all simulator output is E4 -> verdict capped at "Conditional go pending human validation" unless human-validated evidence is attached. Report templates (5): Launch & Pricing Decision Memo (13 parts incl. risk register, compliance gate, "what would change our mind"), Price Sensitivity Readout, Concept & Claims Readout, Market Pulse & Community Risk Watch, Post-launch Calibration Review. Interview bank: 14 modules.
- Feed recommendation: 8 items, half from followed accounts, half ranked by affinity x recency x log engagement; replies/reshares weighted above likes. Activity tiers alt: 8% core / 22% active / 35% casual / 35% lurkers. Opinion update: LLM returns evidence label -2..+2; code applies FJ step (susceptibility 0.2-0.8, bound ~0.5, per-model bias term); also run a numeric-only baseline for comparison.
- Cost (designed prompt): 150 agents/20 rounds = 900 calls -> $0.19 all-Haiku, $0.47 hybrid, $2.35 for 5 seeds; max 300/30 ~ $1.35 hybrid. Four-price five-seed ladder ~ $10-15.
- 8-segment library codes: NEW / REG / IMP / COMP / ENTH / SENIOR / VALUE / GIFT (+ actor accounts). Price ladder example: $199/$249/$299/$333; value challenger $99-179.

## Decisions (user-confirmed 2026-10-18)
- D1 Services: Supabase Postgres (Drizzle ORM) + Inngest for durable background jobs, deployed on Vercel.
- D2 Access: NO auth for now. Keep an optional ACCESS_CODE env gate (off by default) as a one-variable upgrade.
- D3 Name: "ParallelWorldSimulator" -> display "Parallel World Simulator", package `parallel-world-simulator`, short code PWS. Single constant in lib/config/app.ts.
- D4 Understanding summary + assumptions confirmed accurate (LLM = Anthropic Claude behind AI SDK abstraction; Haiku 5.5 agents, Sonnet 5.5 analysis/report; runs checkpointed; 4MB upload cap; English UI light+dark; local git, no push).


## Arbitration log (spec conflicts)
- Verdict enum = go | conditional_go | limited_release | no_go; synthetic-only (E4) capped at conditional_go; `go` needs human_evidence_attached (post-MVP). Exactly four values; no fifth "go" variant.
- Numeric-only baseline = shadow_* columns on agent_states (not a replay run). Accepted.
- UI_DESIGN_SYSTEM addendum requested (defaults 80, presets, day-part labels, replica switcher, bands, verdict banner, evidence grade, compliance gate, audit panel, Create variant, interview route, exports).
- Interview route = /runs/[groupId]/interview (replica selector). Interviews never mutate state.
- Presets: quick 40/1/8, standard 80/3/16 (default), thorough 150/5/20. Caps: MAX_REPLICA_COST_USD 2, MAX_RUN_GROUP_COST_USD 10, MAX_CONCURRENT_RUNS 3, seed text 300k chars, 2,000 entities.
- Determinism invariant: resumed run == uninterrupted run (mock); random streams keyed by (seed, runId, round, purpose, agentId); paired seeds across variants.
- Worlds versioned (rebuild after runs = copy). CSV export. Security headers. 30-day access cookie; /api/health outside gate.
- ADR-0014 wording accepted ("publicly available material ... implementers do not consult its source"). Owner note: name the remote repo parallel-world-simulator (workspace folder carries the reference name).

## Arbitration log 2 (ARCHITECTURE writer conflicts)
- JobDriver method = enqueue; interfaces JobDriver/StepContext/ProgressReporter/JobDefinition in ARCHITECTURE.md are authoritative.
- Inngest cancelOn uses `if: "async.data.runId == event.data.runId"` (match deprecated in 4.24). Optimistic cancel adopted.
- Env names canonical: AI_MODEL_AGENT/ANALYST/WRITER, AI_MODEL_PRICES_JSON, LOG_LEVEL, MAX_REPLICA_COST_USD 2.00, MAX_RUN_GROUP_COST_USD 10.00, MAX_CONCURRENT_RUNS 3.
- FOLDER_STRUCTURE.md wins over UI_DESIGN_SYSTEM s10.1 placement. API.md s9.1 wire codes win over CONVENTIONS s4.3.
- Scaffold hardening backlog (T1.0): health route error shape + logger, engines.node ">=22.12.0 <25" (Node 22.x or 24.x), cacheComponents:false explicit, components.json hooks alias -> @/components/hooks, scripts per TESTING s3, coverage thresholds (enable in Phase 5), install @ai-sdk/react, server-only, @axe-core/playwright, @testing-library/react, happy-dom; env.ts renames + LOG_LEVEL + AI_MODEL_PRICES_JSON + guards (no PGlite in prod, inline on Vercel only with mock, ACCESS_CODE >= 12 chars).
- Docs with CRLF -> normalize to LF (sweep).
