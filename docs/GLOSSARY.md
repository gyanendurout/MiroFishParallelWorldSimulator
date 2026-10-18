# Glossary

Status: v1.0 (2026-10-18) · One-sentence definitions and the code module or table each term maps to.
Conventions: `snake_case` = Postgres table (Drizzle schema in `lib/db/schema/`, columns in `DATA_MODEL.md`); `PascalCase` = Zod schema and TypeScript type in `lib/engine/schemas/`; paths are modules. Formulas and parameters are specified in `ENGINE.md`; requirements in `REQUIREMENTS.md`. UI wording is mapped in §8.

## 1. Inputs and knowledge
| Term | Definition | Code / table |
|---|---|---|
| Scenario | The user's question about a future reaction, with its template, seeds and settings; the root object that owns worlds, run groups, reports and interviews. | `scenarios`; `features/scenarios/` |
| Scenario template | One of seven presets (Launch & pricing, Message / creative test, PR / crisis response, Competitor move, Policy / rule change, Sponsorship / athlete, Custom) that pre-fills the question shape, default events and default report template. | `lib/templates/` |
| Seed document | One piece of seed material — an uploaded PDF, DOCX, TXT or MD file, a fetched URL or pasted text — stored as extracted text with its provenance; raw bytes are not kept. | `seed_documents`; `lib/ingest/` |
| Chunk | A slice of about 3,000 tokens of seed text with 200 tokens of overlap, the unit of extraction and provenance (chunk index). | `lib/ingest/chunk.ts` |
| Entity | A named thing extracted from seeds, typed person, organization, brand, product, community, place, event, concept, metric or policy, with aliases and salience. | `entities` |
| Relation | A typed, directed link between two entities, with a supporting quote. | `relations` |
| Fact | A sourced statement from the seeds (document, chunk index, quote) that feeds the world brief, named actors, the compliance gate and report evidence. | `facts` |
| Salience | An entity's importance, log(mentions) × type weight, used to rank entities and facts. | `entities`; `lib/engine/knowledge/` |
| Knowledge graph | A scenario's entities, relations and facts, shown as a force graph with a table twin and stored relationally without a graph service. | `entities`, `relations`, `facts`; `features/knowledge/` |
| SSRF guard | The URL-fetch check that allows HTTP(S) to public addresses only, re-validates every redirect and enforces time, size and content-type limits. | `lib/ingest/url-fetch.ts` |

## 2. World and population
| Term | Definition | Code / table |
|---|---|---|
| World | A generated synthetic population for one scenario — population spec, agents, social graph, communities and seed posts — reproducible from its seed. | `worlds`; `agents`, `agent_follows`, `communities` |
| World brief | The 150–300-word set of shared public facts every agent knows when a run starts. | `PopulationSpec.worldBrief`, stored with `worlds` |
| Subject | The brand, product or message whose awareness, sentiment and intent are measured, with its aliases. | `PopulationSpec.subject` |
| Population spec | The validated analyst-model output describing the world brief, subject, competitors, 4–8 segments, named actors and 3–6 communities. | `PopulationSpec`; stored with `worlds` |
| Segment | A share of the population with common demographics, psychographics, platform mix, baseline awareness, sentiment and intent, concerns, persuasion triggers and price sensitivity; shares sum to 1. | `PopulationSpec.segments[]`; referenced by `agents` |
| Segment library | A reusable segment set; the built-in pickleball-buyer library is NEW (new or casual), REG (regular recreational), IMP (serious improver), COMP (competitive or tournament), ENTH (gear enthusiast, 2+ paddles a year), SENIOR (comfort-focused 55+), VALUE (deal-seeking switcher) and GIFT (gift or big-box buyer). | `lib/templates/` (example library) |
| Named actor | A role-played account that is not a sampled consumer — competitor brand, media outlet, reviewer, retailer, brand customer service, governing body — named generically unless the name comes from seeds. | `PopulationSpec.namedActors[]` → rows in `agents` |
| Actor overlay | The roughly 3–5% of agents in the example library that are named actors rather than buyers. | `lib/templates/` |
| Community | A Forum community (3–6 per world) that agents join (1–3 each) by interest and segment. | `communities` |
| Agent | One simulated person or named actor with sampled numeric attributes, a model-written narrative (name, handle, bio, voice) and a stored persona prefix. | `agents` |
| Persona prefix | The agent's system prompt, rendered once at world build (≥ 512 tokens, so it is cache-eligible) and reused verbatim in every turn and interview. | `agents.system_prompt` |
| Activity tier | How often an agent acts — lurker (50% of agents), occasional (30%), regular (15%), heavy (5%) — which sets its activation probability. | attribute on `agents` |
| Influence tier | An agent's reach — nano (85%), micro (12%), macro (3%) — which shapes follower counts and feed weight. | attribute on `agents` |
| Stubbornness (λ) | An agent's anchoring to its baseline, in [0.1, 0.9]; a higher λ means its opinion moves less under social influence. | attribute on `agents`; `lib/engine/rounds/` |
| Baseline stance | An agent's starting awareness, sentiment and intent (segment baseline plus seeded noise), which also anchors its opinion update. | attribute on `agents`; first `agent_states` entry |
| Social graph | The seeded follow network (homophily + preferential attachment by influence tier + a small random term) plus community membership. | `agent_follows`; `lib/engine/social-graph/` |
| Seed (random) | The integer from which every sampling, activation and ranking draw is derived, stored on each world and run; not to be confused with a seed document. | `seed` on `worlds` and `runs`; `lib/engine/random.ts` |

## 3. Simulation
| Term | Definition | Code / table |
|---|---|---|
| Run group | One configured simulation of a world under one variant (schedule, events, world variables, limits, models), executed as R replicas; the UI calls it a run. | `run_groups` |
| Run (replica) | One execution of a run group with seed = base seed + replica index; the unit of progress, cost cap and resume. | `runs` |
| Base seed | The run group's seed from which replica seeds derive; variants of one world share it by default. | `run_groups` |
| Paired replicas | Replicas with the same seed in two variants of one world, compared pair by pair to compute relative lift. | `lib/engine/metrics/` |
| Round | One step of simulated time — events, activation, exposure, turns, opinion update, actions, metrics — whose length comes from the round schedule. | `run_rounds` |
| Round schedule | The list of round lengths in simulated hours: `launch-week` (default; 16 rounds, 192 h), `uniform-12h` (14 rounds, 7 days) or custom (≤ 30 rounds); the clock starts Day 1 09:00. | run-group config `schedule`; `lib/templates/` |
| Stretched schedule | A custom schedule with dense early rounds, then daily and finally weekly or longer rounds, for scenarios that play out over months (used by the example library). | `lib/templates/` |
| Event (intervention) | A scheduled occurrence at a simulated time — a narrator, brand, competitor, media or named-actor post and/or a world-variable change — applied at the start of its round. | `run_events` |
| World variable | A named value such as `price` that agents see in context, that events can set and that variants usually differ by. | run-group config and `run_events` |
| Variant | The labelled alternative a run group represents (for example "$249" or "Message B"), lettered A–D in comparisons. | `run_groups.variant` |
| Feed | The simulated short-post platform (≤ 280 characters per post) where each agent sees a ranked top 8 of posts. | `posts` with platform `feed` |
| Forum | The simulated threaded platform (≤ 800 characters per post) organised in communities and ranked by hot score. | `posts` with platform `forum` |
| Feed score | 0.35·recency + 0.25·log1p(engagement)·influence(author) + 0.25·affinity + 0.15·relevance; the top 8 posts form an agent's feed. | `lib/engine/rounds/` |
| Hot score | The Forum thread ranking: log10 of net votes plus an age term in which ten times the votes is worth about 12.5 hours of recency. | `lib/engine/rounds/` |
| Activation | The per-round draw that makes an agent LLM-active: tier base probability × round-length factor × 1.5 when mentioned, forced after 6 idle rounds for non-lurkers, capped by `maxActivePerRound` (default 40). | `lib/engine/rounds/` |
| Exposure | The deterministic record of which posts an agent saw in a round; exposure to the subject makes the agent aware. | `exposures` |
| Agent turn | One structured model call for an LLM-active agent returning an inner thought, ≤ 3 actions, a self-reported state and a memory note. | `AgentTurn`; writes `posts`, `reactions`, `agent_states` |
| Action | What an agent does in a turn: post, reply, repost or quote on the Feed or Forum, like, follow, or nothing. | `posts`, `reactions`, `agent_follows` |
| Agent memory | Per agent per run: ≤ 6 recent exposures, ≤ 3 own actions, a ≤ 120-word rolling summary and ≤ 5 notable interactions. | `agent_states` |
| Opinion update | The per-round hybrid stance update: a Friedkin–Johnsen step with a bounded-confidence gate (β = 0.3, ε = 0.6, anchored to baseline by λ) for every exposed agent, blended 0.6 model / 0.4 numeric for LLM-active agents. | `agent_states`; `lib/engine/rounds/` |
| Numeric-only baseline | A trajectory of awareness, sentiment and intent computed alongside each replica from the same world, graph, feeds and events with no model calls or blending (exposures and the numeric rule only), showing what the language layer adds. | `agent_states` shadow columns; `lib/engine/rounds/` |
| Narrative | An analyst-model summary of one strand of conversation (title, summary, stance, driving segments, representative post ids, momentum), produced every 4 rounds and at the end. | `narratives` |
| Run brief | The short statement of world brief, events and variant given to an agent when it is interviewed. | `lib/engine/interview/` |

## 4. Measurement
| Term | Definition | Code / table |
|---|---|---|
| Awareness | The share of agents exposed to the subject at least once; it never decreases. | `run_rounds.metrics` |
| Sentiment | Agents' stance toward the subject in [−1, 1], reported as a mean and a 5-bin histogram, overall and per segment. | `run_rounds.metrics` |
| Intent | Agents' purchase or adoption intent in [0, 1], reported as a mean and a histogram, overall and per segment. | `run_rounds.metrics` |
| Share of voice | Posts tagged with the subject as a share of posts tagged with the subject or any competitor. | `run_rounds.metrics` |
| Virality | Reposts per post in a round. | `run_rounds.metrics` |
| Cascade | The tree of reposts, quotes and replies under a post, measured by size (posts) and depth (levels) for the top threads. | `run_rounds.metrics` |
| E-I index | (external − internal) / (external + internal) interactions across versus within segments; −1 is fully insular (polarised), +1 fully cross-segment. | `run_rounds.metrics` |
| Gini (attention concentration) | The inequality of engagement across authors: 0 when all authors get equal engagement, close to 1 when one author gets it all. | `run_rounds.metrics` |
| Stance diversity | The standard deviation of sentiment across agents, reported with its change from baseline. | `run_rounds.metrics` |
| Band | The 10–90% range of a metric across replicas (linear-interpolated percentiles), always shown with the median and n. | `lib/engine/metrics/` |
| Relative lift | The paired difference between a variant and the baseline variant, computed per replica pair and summarised as median and band — a ratio for rates and shares, an absolute delta for sentiment and index metrics. | `lib/engine/metrics/` |
| No added signal | The audit-panel flag for a metric whose difference from the numeric-only baseline lies inside the replica band. | `lib/engine/report/` |

## 5. Reporting
| Term | Definition | Code / table |
|---|---|---|
| Report template | One of five section blueprints: Launch & Pricing Decision Memo, Price Sensitivity Readout, Concept & Claims Readout, Market Pulse & Community Risk Watch, and Post-launch Calibration Review (Later). | `lib/templates/`; `reports.template` |
| Evidence pack | The deterministic bundle a report is written from: configuration, variant, metric series with bands, numeric-only baseline, per-segment series, narratives, top posts, cascades, cost, panels and key facts. | `lib/engine/report/`; statistics and hash stored with `reports` |
| Evidence grade | The E1–E5 label for the kind of evidence behind a number: E1 in-market behaviour, E2 incentive-aligned or choice-based human data with calibration, E3 uncalibrated human stated preference, E4 synthetic only (all simulator output), E5 analogs or expert judgment. | `reports` header; `lib/engine/report/` |
| Verdict | The decision memo's call — Go, Conditional go, Limited release or No-go — stated with the evidence table that justifies it. | `reports.sections` (verdict section) |
| Verdict ceiling | The rule that a report backed only by E4 evidence, or with an open compliance condition, can say at most Conditional go. | `lib/engine/report/` |
| Prediction | A headline forecast row: metric, median, 10–90% band, confidence, basis and evidence grade. | `reports.predictions` |
| Confidence | How far to trust an estimate, from 0 to 1, shown as High (≥ 0.75), Moderate (0.50–0.74) or Low (< 0.50) with its number. | `reports.predictions` |
| Risk register | The memo's list of specific risk events, each with probability, impact, proximity, recoverability, a leading indicator and a mitigation. | `reports.sections` |
| Compliance & certification gate | The memo section listing regulatory and certification conditions (for paddles: approved-list status, power and spin limits, production-vs-certified audit) with their status from the seeds or "unverified"; open items block a Go. | `reports.sections` |
| What would change our mind | The confidence statement naming the biggest untested assumption and the observations that would reverse the recommendation. | `reports.sections` |
| ChartSpec | A JSON chart declaration that points at evidence-pack series and is rendered client-side with a table twin. | `ChartSpec`; `components/charts/` |
| Citation validation | The post-hoc check that every quote names a post id in the evidence pack and matches its stored text; failing quotes are dropped and counted. | `lib/engine/report/` |
| Synthetic-evidence label | The mandatory text "synthetic evidence: directional, best for comparing options, not for absolute market sizing", shown on every report's first screen and in its Methodology. | `lib/templates/` |
| Audit panel | The "How this report was built" panel: evidence-pack statistics, models and versions, seeds, sections, citation results, verdict downgrades, the numeric-only baseline comparison, time and cost. | `features/reports/` |

## 6. Interviews, panels and pricing methods
| Term | Definition | Code / table |
|---|---|---|
| Interview | A streamed one-to-one chat with an agent after a run, grounded in its persona prefix, final state, memory and the run brief; the transcript is stored. | `interviews` (single) |
| Silent interview | The rule that interview and panel answers are never written back into an agent's state or memory, so measuring does not change what is measured. | `lib/engine/interview/` |
| Panel | A survey of selected agents with a question set (answer types scale, yesno, choice, open, price_psm, price_gg), answered in free text, mapped to scales and aggregated by segment. | `interviews` (panel); `lib/engine/interview/` |
| Question bank | Fourteen editable modules: player profile, reference price, Van Westendorp, Gabor-Granger, choice task, MaxDiff, value & backlash, durability & warranty, approval & rules, social proof & channel, switching & timing, NPS after a simulated hands-on, anti-sycophancy probes and segment probes. | `lib/templates/` |
| Free-text-first mapping | Agents answer in words and an analyst-model pass maps each answer to the question's scale (an SSR-style approach); embeddings-based semantic-similarity rating is a roadmap item. | `lib/engine/interview/` |
| MaxDiff | A best-worst choice among claim items, scored by best-minus-worst counts in the MVP. | `lib/engine/interview/` |
| PSM (Van Westendorp Price Sensitivity Meter) | Four price questions — too cheap, bargain, getting expensive, too expensive — whose cumulative curves cross at OPP, IPP, PMC and PME; out-of-order answers are excluded and counted. Convention: TooCheap(x) and Bargain(x) are the shares whose threshold is ≥ x (falling curves); GettingExpensive(x) and TooExpensive(x) the shares whose threshold is ≤ x (rising curves). | `lib/engine/interview/` (PSM) |
| OPP (optimal price point) | The price where the too-cheap and too-expensive curves cross. | PSM output |
| IPP (indifference price point) | The price where the bargain and getting-expensive curves cross. | PSM output |
| PMC (point of marginal cheapness) | The price where the too-cheap and getting-expensive curves cross; the lower end of the acceptable range. | PSM output |
| PME (point of marginal expensiveness) | The price where the too-expensive and bargain curves cross; the upper end of the acceptable range. | PSM output |
| Range of acceptable prices | The span from PMC to PME. | PSM output |
| Gabor-Granger | A price-ladder method in which each agent rates purchase likelihood on five points from a randomized start price, stepping up after "definitely" or "probably" and down otherwise; demand D(p) is the share whose highest accepted price is ≥ p, and the revenue index is p·D(p). | `lib/engine/interview/` (Gabor-Granger) |

## 7. Platform and operations
| Term | Definition | Code / table |
|---|---|---|
| Mock mode | `AI_PROVIDER=mock`: a deterministic, schema-driven provider for every model role (< 5 ms per call, $0), used by tests, demos and zero-setup local runs and marked "Mock" in the UI and exports. | `lib/ai/mock/` |
| Inline driver | `JOB_DRIVER=inline`: runs the same step functions sequentially in-process instead of through Inngest, for tests, CI and local demos. | `lib/jobs/drivers/inline.ts` |
| Inngest driver | The production job driver: Inngest calls `/api/inngest` once per step, with retries, concurrency limits and cancellation. | `lib/jobs/drivers/inngest.ts`; `lib/jobs/functions/` |
| Job driver | The interface both drivers implement, so the engine never depends on Inngest. | `lib/jobs/driver.ts` |
| Step | One durable unit of job work (≤ 120 s planned, ≤ 25 model calls) whose results are checkpointed in the database. | `lib/jobs/functions/` |
| PGlite driver | `DATABASE_DRIVER=pglite`: embedded Postgres used when `DATABASE_URL` is unset, stored in `./.data/pglite`, with the same migrations as Supabase. | `lib/db/client.ts` |
| Access code | The optional passcode in `ACCESS_CODE`; when set, a signed-cookie gate protects every page and API except `/api/inngest` and `/api/health`. | middleware/proxy; `lib/config/env.ts` |
| Model role | The job a model does — agent (personas, turns, interviews) or analyst/writer (extraction, spec, narratives, mapping, reports) — mapped to Claude models via the AI SDK. | `lib/config/models.ts` |
| Call record | One row per model call with role, model id, tokens, cost, latency and status, and never the prompt by default. | `llm_calls` |
| Job event | One log entry per step start, finish, retry or error, shown in the run's log drawer. | `job_events` |
| Progress record | A run's live status: phase, round, batch, done/total, ETA and cost so far. | `runs.progress` |
| Cost cap | The spending limits of a run group: the per-replica cap `maxCostUsd` (≤ `MAX_REPLICA_COST_USD`, default 2.00 USD) and the per-group cap `maxGroupCostUsd` (≤ `MAX_RUN_GROUP_COST_USD`, default 10.00 USD); reaching either ends the replica as completed_partial (reason `cost_cap` or `group_cost_cap`). | run config; `lib/config/limits.ts` |
| Reference project | The open-source simulator studied for capability parity; it is named only in ADR-0014 and is never referenced in the product. | `docs/DECISIONS/ADR-0014-clean-room-build.md` |

## 8. UI wording and engineering terms
The UI follows `UI_DESIGN_SYSTEM.md` §8.2. Rounds vary in length (6–24 simulated hours on `launch-week`), so the UI shows simulated day and time, not "one round = one day".

| UI says | Engineering term |
|---|---|
| Scenario | scenario |
| Seed | seed document |
| World | world |
| Agent, agent profile | agent |
| Segment | segment |
| Run | run group |
| Replica | run (replica) |
| Day 3 · 09:40 | simulated time (round numbers appear only in logs) |
| Event | event (intervention) |
| Variant A–D | variant |
| Report · Interview · Panel | report · interview · panel |
| Feed · Forum | the two simulated platforms (never named after real networks) |
