# Roadmap

Status: v1.0 (2026-10-18) · Scope source: `REQUIREMENTS.md` (MVP = this build). Anything not in the MVP lands here first; master plan §5 sends scope creep here.
Each item lists value, effort and dependencies. Effort: **S** ≤ 2 agent-days including tests and docs · **M** 3–7 days · **L** more than a week, or new infrastructure or a new decision (ADR). Order inside a bucket is the suggested sequence.

## 1. MVP (this build)
- [ ] Scenarios — dashboard, seven templates, three-step wizard, hub with six tabs, lifecycle, edit and delete (FR-SCN-01…08)
- [ ] Seeds — files ≤ 4 MB, URLs behind the SSRF guard, pasted text, seed-text cap, stale and re-extract, prompt-injection hygiene (FR-SEED-01…08)
- [ ] Knowledge graph — extraction job, provenance, merge and dedupe, force graph with table twin, 2,000-entity cap, re-extract, feeds the world and the compliance gate (FR-KG-01…07)
- [ ] World — population spec with guardrails, segment sources including the 8-segment library, attributes-first sampling, persona prefixes, seeded social graph, seed posts, World tab, copy-on-write rebuild, regenerate, reproducibility (FR-WLD-01…14)
- [ ] Runs — run setup, schedules (`launch-week`, `uniform-12h`, custom), round loop, activation, exposure, agent turns, opinion update, memory, metrics, narratives, live page, post browser, progress and logs, cancel, resume, statuses, history (FR-RUN-01…17)
- [ ] Events and variants — events with world variables, template defaults, timeline editor, create variant, paired seeds (FR-EVT-01…06)
- [ ] Replicas and baselines — 1–7 replicas, seeds, concurrency, median and band, replica switcher, partial groups, numeric-only baseline per run group (FR-REP-01…07)
- [ ] Reports — four MVP templates, report job, evidence pack, 14-section Launch & Pricing Decision Memo, verdict with the E4 ceiling, evidence grade on every report, predictions, charts, citation validation, risk register, compliance & certification gate, "what would change our mind", recommendations, synthetic label on page one, audit panel with the baseline comparison, report page, price section, several reports per group (FR-RPT-01…18)
- [ ] Interviews and panels — agent picker, silent streamed chat, panel builder, step size, free-text-first mapping, results by segment, Van Westendorp, Gabor-Granger, 14-module question bank, Interviews tab (FR-INT-01…10)
- [ ] Comparison — 2–4 run groups, paired relative lift, overlaid trajectories, ranking against seed noise and the baseline (FR-CMP-01…04)
- [ ] Cost and limits — call records, cost display, estimates, per-replica cap, hard limits, step budgets, 429 handling, output-token limits (FR-COST-01…08)
- [ ] Settings and health — read-only settings, `/api/health`, mock and outage banner (FR-SET-01…03)
- [ ] Access gate — off by default, signed-cookie gate, session hygiene, rotation, signed job endpoint (FR-ACC-01…05)
- [ ] Mock and demo mode — deterministic provider, plausible output, byte-identical replays, zero-setup clone, inline driver, mock marker (FR-MOCK-01…06)
- [ ] Example library — three examples with stretched schedules, **Try an example**, e2e fixtures, idempotent load (FR-EX-01…05)
- [ ] Export — Markdown, print-to-PDF, CSV of tables (FR-EXP-01…03)
- [ ] Non-functional gates — NFR-01…25; acceptance checklist S1–S12 (REQUIREMENTS §10)
- [ ] Harness and docs — `CLAUDE.md`, `AGENTS.md`, `.claude/` agents, skills and hooks, the docs set, ADRs, CODEMAPS, graphify map, `docs/MEMORY.md` (DESIGN §12)
- [ ] Deployment — Vercel Pro project, Supabase, Inngest integration, runbook (DESIGN §11)

## 2. Path to a higher evidence grade
Every MVP number is grade E4 (synthetic only) and synthetic-only verdicts stop at Conditional go (FR-RPT-05, FR-RPT-06). The grade rises only with human or market evidence:

| Stage | What it adds | Grade it enables | Bucket |
|---|---|---|---|
| MVP | replicas with bands, numeric-only baseline in the audit panel, cited evidence | E4, honestly labelled | this build |
| Calibration panel | a 50–300-person human panel on the same stimuli, attached to reports; one study corrected 83–94% of subgroup bias with a sample this size (Tigre & Souto, R5) | E2 or E3 on matching predictions; unconditional Go possible | v1.2 |
| Calibration review | predicted vs actual for launched products | measured bias per KPI | v1.2 |
| Backtests | 2–3 replays of dated events (for example the July 2025 decertifications or the March 2026 delisting) with seeds as of that date | measured accuracy of the simulator itself | Later |
| Bayesian calibration layer | explicit belief state and per-model bias terms fitted on panels and backtests | calibrated rather than labelled uncertainty | Later |

## 3. v1.1 — tighten the loop
| # | Item | Value | Effort | Dependencies | Refs |
|---|---|---|---|---|---|
| 1 | Social-listening import | Grounds worlds in dated, real community data: baseline sentiment, topic and complaint mix, share-of-voice and negative-share priors instead of constants | M | Access to the team's Community Intel social-listening tooling (an MCP server already exists in the team's tooling; the app needs an export or API path, or a harness skill that writes seed documents through the seeds API); data caveats carried into seeds (small counts, brand-centric coverage, unlabelled items); privacy review | FR-SEED-10, FR-WLD-15 |
| 2 | Webhook / Slack delivery of reports | Finished reports reach the team channel with verdict, evidence grade and link | S | Report-completed event; webhook URL kept as a secret; fixed outbound host | FR-EXP-06 |
| 3 | PDF export (server-rendered) | Consistent, leadership-ready files | M | Print layout (FR-EXP-02); a renderer that fits function limits; server-side chart rendering from ChartSpec | FR-EXP-04 |
| 4 | Interaction-graph visualisation | Shows who influenced whom and how cascades formed | M | Reuse of the knowledge-graph force component; queries over posts, reactions and follows; round filter | FR-RUN-18 |
| 5 | Vercel Blob client uploads for files > 4 MB | Large decks and reports without the 4.5 MB request-body limit | S | `@vercel/blob` client uploads with a token-issuing route; raw files deleted after parsing to keep the no-raw-bytes rule | FR-SEED-11 |
| 6 | Named stretched schedule preset | Month-scale user scenarios without hand-built schedules | S | Custom schedules (MVP); cost estimate for longer runs | FR-RUN-02, Q5 |
| 7 | Dry run (mock) in live deployments | Rehearse a setup at $0 | S | Per-run provider override; labelling | FR-MOCK-07 |
| 8 | Access-attempt throttling | Brute-force resistance for the gate | S | Small attempts table or key-value store | FR-ACC-06 |
| 9 | Duplicate scenario | Faster what-ifs on a new question | S | Seed copy | FR-SCN-09 |
| 10 | Monthly spend view | Budget tracking by scenario and model role | S | Call records (MVP) | FR-COST-09 |
| 11 | Bulk run export | Offline analysis and archiving | S | Cursor-based export endpoints | FR-EXP-05 |
| 12 | Worker-thread isolation for seed parsers | A hostile upload or page can no longer stall or exhaust the request's function: pdf.js, JSZip/mammoth and linkedom/Readability run in a `node:worker_threads` Worker with a heap cap (`resourceLimits`) and a wall-clock kill, so the paths the in-thread guards do not measure (PDF filters other than FlateDecode, encrypted streams) are bounded as well | M | Worker threads inside Vercel functions; byte buffers transferred, not copied; the in-thread guards of ARCHITECTURE §10.3 stay as the cheap first line | FR-SEED-01, FR-SEED-02, FR-SEED-04 |
| 13 | PDF fuzz and resource test pass in CI | Catches new hostile PDF shapes (LZW/RunLength image streams, filter chains, xref tricks) and memory or CPU regressions before release, since those paths reach pdf.js unmeasured until item 12 lands | S | Seeded PDF mutation corpus beside `lib/ingest/parse/hostile.test.ts`; CPU-time and heap assertions; a CI job with a hard timeout | FR-SEED-01, FR-SEED-02 |

## 4. v1.2 — raise the evidence grade, add people
| # | Item | Value | Effort | Dependencies | Refs |
|---|---|---|---|---|---|
| 1 | Human calibration panel and evidence attachment | Moves matching predictions from E4 to E2 or E3 and allows an unconditional Go | M | Panel import format and grading owner (Q1); storage of human data in the team database; report grade line | FR-RPT-21 |
| 2 | Post-launch Calibration Review | Predicted vs actual per KPI; first accuracy evidence | M | Actuals entry; stored predictions (MVP) | FR-RPT-19 |
| 3 | Temporal validity on facts | "What was true when" for prices and rules; prerequisite for backtests | M | Facts schema change; extraction prompt update; world "as of" date | FR-KG-08 |
| 4 | Embeddings-based SSR mapping | Mapping closer to the published method; fewer analyst calls | M | An embeddings-capable provider in the AI SDK registry (new ADR); anchor statements per scale; side-by-side validation against the current mapper | FR-INT-11 |
| 5 | Realtime updates (Supabase Realtime) | Smoother live page, fewer requests | M | Postgres driver only (PGlite keeps polling); channel authorisation (accounts or signed broadcast); revisit ADR-0008 | FR-RUN-19 |
| 6 | User accounts and roles | Attribution, per-user history, viewer / editor / admin permissions | L | Supabase Auth; ownership columns and migration; row-level security; supersedes ADR-0009 | FR-ACC-07 |
| 7 | Scheduled re-runs | Refresh key scenarios when seeds or model versions change | M | Vercel Pro cron or Inngest scheduled functions; per-schedule cost caps; webhook delivery (v1.1) | — |
| 8 | Ask the report | Follow-up questions answered from the evidence pack with citations | M | Evidence pack and citation validation (MVP) | FR-RPT-20 |
| 9 | Live event injection | "What if" during a running simulation | M | Events read per round from the database (MVP); UI controls; audit logging | FR-EVT-07 |
| 10 | Editable defaults in the database | Change defaults without redeploying | S | Settings table; environment values as ceilings | FR-SET-04 |

## 5. Later
| # | Item | Value | Effort | Dependencies | Refs |
|---|---|---|---|---|---|
| 1 | Calibration and backtesting harness | Measures accuracy and bias against real outcomes by replaying 2–3 dated events with seeds as of that date | L | Temporal facts and calibration review (v1.2); social-listening import (v1.1); archived seed sets | FR-KG-08, FR-RPT-19 |
| 2 | Bayesian calibration layer | Explicit per-agent belief state with one prior-strength parameter (reproduced Friedkin–Johnsen fixed points with R² 0.93–0.99 in a source cited by R4) plus model- and topic-specific bias terms (cut cumulative opinion error by up to 88% in one 2026 study) | L | Calibration panel (v1.2) and backtests; engine change behind a flag; new ADR refining ADR-0006 and ADR-0017 | — |
| 3 | Vercel Workflows driver | One vendor fewer | M | `JobDriver` parity tests (same step names and events); a replacement for Inngest concurrency and throttling, which Workflows lacks; revisit ADR-0015 | — |
| 4 | Batch API for Claude models for offline replicas | About 50% cheaper agent turns for overnight ensembles | L | Asynchronous submit and poll per round (round barriers make latency the main cost); batch prices in the cost table; never for live runs | FR-COST-10 |
| 5 | Multi-language | Non-English markets (agent language and UI) | L | UI internationalisation; prompts and question bank per language; validity evidence is mostly US and English, so labels must say so | — |
| 6 | Robustness replicas | Separates seed noise from model, prompt and population effects | M | Second model or prompt variant; population re-draw | FR-REP-08 |
| 7 | Choice-based conjoint and full MaxDiff | Feature, price and brand trade-offs | L | Experimental-design generator; utility estimation | FR-INT-12 |
| 8 | Multiple draws per agent | Counters variance compression in panels | S | Panel job; cost estimate | FR-INT-13 |
| 9 | Cross-scenario comparison | Learning across questions | M | Re-weighting to a common segment mix | FR-CMP-05 |
| 10 | Data-anchored segment shares | Replaces researcher-chosen shares | M | Social-listening import or market data | FR-WLD-15 |
| 11 | OCR and PDF by URL | Scanned documents and linked PDFs | M | OCR within function limits; content-type allowlist extension in the SSRF guard | FR-SEED-09 |

## 6. Not planned
See REQUIREMENTS §9: public multi-tenant SaaS, posting to real networks, re-creating the reference project, guaranteed accuracy, absolute market sizing or price optimization, digital twins of real people.

## 7. Changing this roadmap
- New requests enter through the harness `enhance` skill: requirement → FR row (MVP or Later) in `REQUIREMENTS.md` → bucket here → ADR when a decision changes.
- An item enters a build only when its acceptance criteria are written and its dependencies are done.
- A superseded decision gets a new ADR; the old one is marked "Superseded by ADR-xxxx".
