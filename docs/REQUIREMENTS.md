# Parallel World Simulator — Product Requirements (PRD)

Status: v1.0 (2026-10-18) · Derived from `docs/design/DESIGN.md` v0.3 (approved) and the research report `reports/Parallel world simulator build research.md`. On conflict DESIGN wins and this file is corrected.
Scope: product behaviour of the MVP build and the boundary to the backlog. Schema, API and engine detail: `DATA_MODEL.md`, `API.md`, `ENGINE.md`, `ARCHITECTURE.md`; look and behaviour: `UI_DESIGN_SYSTEM.md`; terms: `GLOSSARY.md`; sequencing: `ROADMAP.md`; decisions: `DECISIONS/`.
Priority: **MVP** = in this build; **Later** = tracked in `ROADMAP.md`. Anything not marked MVP here is out of the build (master plan §5).

Contents: 1 Vision · 2 Users · 3 Journeys · 4 Functional requirements · 5 Non-functional requirements · 6 Capability parity · 7 Constraints · 8 Assumptions · 9 Out of scope · 10 Success metrics · 11 Open questions · 12 Sources and consistency notes

---

## 1. Vision and positioning

### 1.1 Product description
Parallel World Simulator (PWS) is an internal web app for a consumer sports brand team (pickleball and table tennis). A teammate types a question about a future reaction — a launch, a price, a message, a crisis, a competitor move, a rule change, a sponsorship — and adds seed material (files, links, pasted notes). PWS extracts a knowledge graph from the seeds, generates a synthetic population of persona agents with a seeded social graph, and runs a multi-round simulation on two simulated platforms (a short-post **Feed** and a threaded **Forum**) with scheduled events. Each configuration runs as several replicas, so every metric comes with an uncertainty band, and a numeric-only baseline shows what the language layer adds. PWS then writes a cited decision memo with charts and an evidence grade, lets the user interview agents or survey panels (including Van Westendorp and Gabor-Granger price questions), and compares variant worlds side by side, for example four price points.

### 1.2 Vision
A rehearsal room for market decisions: cheap, fast, directional answers to "what happens if…", with the evidence on the page, before money goes into campaigns, inventory or fieldwork.

### 1.3 Positioning
| | |
|---|---|
| For | the brand's marketing, product and insights people (a handful of users, occasional runs) |
| Who need | a directional read on community reaction to options before committing |
| PWS is | a decision-rehearsal instrument: synthetic population + measured conversation + cited memo |
| Unlike | surveys and panels (weeks, cost), social listening (shows the past only), general chat assistants (no population, no measurement, no evidence trail) and the reference project (qualitative prose, single runs, no metrics or citation ids; §6) |
| It gives | variant comparisons as relative lift with bands, segment narratives, objections and risks, every quote traceable to a simulated post |

### 1.4 What a simulation can and cannot tell you
PWS output is synthetic evidence. Every report carries the label *"synthetic evidence: directional, best for comparing options, not for absolute market sizing"* (FR-RPT-14). All simulator output is evidence grade **E4** (synthetic only) on the E1–E5 scale (`GLOSSARY.md`), so without attached human evidence the strongest verdict is **Conditional go** (FR-RPT-05, FR-RPT-06). PWS is for relative comparison and early exploration, not for absolute market sizing or price optimization (C10).

| Use | Status | Evidence (research notes R4, R5) | PWS response |
|---|---|---|---|
| Ranking options (which variant moves sentiment or intent more) | Supported | Across 70 preregistered experiments, model predictions explained 91% of the variance in average treatment effects after adjusting for measurement error; laypeople 84% (Hewitt et al., via Anthis et al. 2025) | Variants with paired replicas; relative lift with bands (FR-CMP-02) |
| Narratives, objections, misreadings by segment | Supported, qualitative | Population-level patterns reproduce when agents are conditioned on real distributions (SocioVerse: up to 0.922 state-level election accuracy) | Segment-conditioned population; narratives with cited posts (FR-RUN-10) |
| Absolute levels (reach, intent %, market size) | Not supported | Digital twins were less dispersed than humans in 154 of 164 outcomes (Peng et al., arXiv 2509.19088); stated intent overstates demand | Medians with bands, no market sizing, mandatory label |
| Willingness to pay, price elasticity | Exploratory only | Model WTP is sometimes wrong-signed and biased upward (Brand, Israeli & Ngwe, HBS WP 23-062; Reusens et al. 2026); useful for early exploration, not a substitute for incentive-compatible WTP in price optimization (Oetzel & Maiberger, J. Marketing Analytics, 2026-09-28) | PSM and Gabor-Granger locate corridors and cliffs; reports recommend human validation |
| Subgroup precision | Weak | Subgroup errors of 10–30 points hide behind good aggregates; a 50–300-person calibration sample corrected 83–94% of the bias (Tigre & Souto, arXiv 2609.13148) | Segment results presented as directional; calibration panel on the roadmap |
| Predicting individual reactions | Weak | Agents reached MCC 0.29 vs 0.36 for a TF-IDF classifier (Bojic et al.) | Not offered as a feature |
| Numeric survey answers | Needs method | Direct numeric Likert answers from models are unrealistically peaked; free text mapped to scales reached 90% of human test-retest reliability (Maier et al., arXiv 2510.08338; vendor-affiliated authors) | Free-text-first panels (FR-INT-05) |
| Single runs | Misleading | Most published simulations report one run; single runs are under-dispersed and not reproducible (Larooij & Törnberg review) | Replicas by default (FR-REP-01) |
| Stability over time | Drifts | The same prompt gave different results three months apart (Bisbee et al., Political Analysis 2024) | Model ids pinned and stored with every artifact (NFR-10) |
| Whether the language layer adds signal | Must be shown | The reference project has no published backtest; its one outside test (one day, about 25 agents) found no gain over a single model call (R4) | Numeric-only baseline per run group, compared in the audit panel (FR-REP-07); calibration and backtests on the roadmap |

Working rule: use PWS to decide **what to test and which option is least risky**; validate high-stakes price decisions with human data (150–300 respondents per concept cell, or an in-market test of 2–3 prices; R5).

---

## 2. Users

### 2.1 Personas
| Persona | Context | Goals | Frustrations today | Main journeys |
|---|---|---|---|---|
| P1 Marketing lead | Owns launches, campaigns, sponsorships and PR; presents to leadership | A defensible read on reaction within a day; a memo to share; pick the message and the response line | Surveys take weeks and money; social listening shows only the past; agency decks are opaque; AI tools sound certain without evidence | J1, J3, J4, J6 |
| P2 Product manager | Owns the paddle line, price ladder, features and claims | Compare price points and configurations; find price cliffs and objections by segment; plan competitor responses | Cannot A/B a price before launch; averages hide segments; no quick way to test four prices | J1–J6 |
| P3 Insights analyst | Owns research methods; is asked "how do we know?" | Reproducible runs, distributions with n, stated method conventions, evidence grades, verifiable quotes, cost, exports | Black boxes; single runs; numbers without n; quotes that cannot be traced | J4, J5, J6 |
| P4 Engineer (maintainer) | Keeps PWS running and extends it through the agent harness | Zero-setup local runs, deterministic tests, docs and ADRs that make code-reading optional, logs, cost guardrails, simple deploy | Serverless timeouts; flaky model-dependent tests; provider lock-in; undocumented decisions | Settings and health; every journey in mock mode |

### 2.2 Jobs to be done
| ID | When… | I want to… | So that… | Persona |
|---|---|---|---|---|
| JTBD-1 | preparing a launch or price decision | rehearse how each segment reacts to each option | I pick the least risky option and prepare answers to the top objections | P1, P2 |
| JTBD-2 | choosing between messages or creatives | compare resonance and misreadings by segment | I brief the agency with evidence, not taste | P1 |
| JTBD-3 | a PR issue or a rule change may break | see how sentiment evolves under alternative responses | I choose a response and holding lines before it happens | P1 |
| JTBD-4 | a competitor launches or cuts price | see share-of-voice and switching risk | I decide whether and how to respond | P2 |
| JTBD-5 | someone asks "how do we know?" | show method, evidence grade, bands, cited quotes and cost | the recommendation is defended or qualified honestly | P3 |
| JTBD-6 | a finding surprises me | interview agents or survey a panel, including price questions | I understand why and form the next hypothesis | P2, P3 |
| JTBD-7 | maintaining or extending PWS | run everything locally with no accounts and read health, logs and cost | I change it safely through the harness | P4 |

---

## 3. User journeys
Status names are illustrative; canonical enums live in `DATA_MODEL.md`.

### J1 Create a scenario
Entry: dashboard `/` (or its empty state). Exit: scenario `ready`, knowledge graph available, hub shows **Build world**.
1. Choose **New scenario** or a template card → wizard step 1 (FR-SCN-03).
2. Pick one of seven templates and write the question (20–300 characters) → **Next**; a `draft` scenario is saved.
3. Step 2 Seeds: upload files, add links, paste text; each seed shows parse status and word count. The step is optional.
4. Step 3 Population: agents N (20–300, default 80); segment source (propose from seeds · 8-segment pickleball-buyer library · define my own); advanced: random seed.
5. **Create** → knowledge extraction starts (`ingesting`) with visible progress → `ready`.
Failure exits: a rejected seed shows its reason and the other seeds are kept; extraction failure shows the error with **Retry**; no seeds → warning "the world will rely on general knowledge", creation still allowed.

### J2 Build the world
Entry: scenario `ready`. Exit: world ready; World tab shows segments, agents and diversity statistics; **Start run** enabled.
1. **Build world** → population spec → agent batches → social graph → seed posts, with progress.
2. Review segments (share, baselines, concerns, triggers), diversity statistics, the agent table and persona drawer.
3. Optional: edit segments, subject or competitors → **Rebuild** (a world that already has runs is copied, never changed), or **Regenerate** with a new seed.
Failure exits: invalid specs are repaired automatically with a logged note; a build failure shows the error with **Retry**.

### J3 Run a simulation
Entry: world ready. Exit: run group terminal — completed, completed_partial (with reason), failed (with **Resume**) or cancelled; a report job has started if auto-report is on.
1. Runs → **New run**: variant label, round schedule, replicas (live cost estimate), max active agents per round, cost caps (per replica and per run group), events (template defaults pre-filled), auto-report.
2. **Start run** → `/runs/[groupId]`.
3. Watch: progress header (replicas, simulated day and round, ETA, cost), metric panels with median and band, live Feed and Forum with replica switcher and filters, event timeline, log drawer.
4. Optional: **Cancel** (with confirmation), or **Resume** after a failure.

### J4 Read the report
Entry: a report exists (written automatically, or via Reports → **Write report** with a chosen template). Exit: memo read and exported (Markdown or print-to-PDF), or a follow-up started (interview, variant).
1. Open `/reports/[id]`: verdict or bottom line with evidence grade, executive summary, predictions with bands, charts, segments, narratives with quotes, risk register, compliance gate, recommendations, what would change our mind, methodology.
2. Select a quote → the simulated post in context (round, platform, author segment).
3. Open **How this report was built** (audit panel), including the numeric-only baseline comparison.
4. **Export Markdown**, or print.

### J5 Interrogate the world
Entry: a completed run group. Exit: interview transcript or panel results stored, listed under Interviews and available to the next report.
1. `/runs/[groupId]/interview` → pick an agent (search, segment, stance) → streamed chat; the transcript is saved and the agent's state is untouched.
2. Or **Panel survey**: choose the replica and agents (all · per-segment quotas · random k); add modules from the 14-module question bank (FR-INT-09) or custom questions; read the estimate → **Run panel** → progress → results by segment with quotes and price curves.
3. Optional: **Write report** again to include the panel.

### J6 Compare worlds
Entry: at least one completed run group on a world. Exit: comparison report with relative lift and bands.
1. On a run group, **Create variant** → change the label, events or world variables (for example `price`) → **Start run** (paired seeds); repeat for up to four variants.
2. Reports → **Compare runs** → pick 2–4 completed run groups and the baseline → **Write comparison report**.
3. Read the lift table, overlaid trajectories, segment lifts and the ranking ("no clear winner" when bands overlap).

---

## 4. Functional requirements
Columns: ID · requirement · priority · one-line rationale · acceptance criteria (Given/When/Then). IDs are stable; retired IDs are never reused.

### 4.1 Scenarios (SCN)
| ID | Requirement | Pri | Rationale | Acceptance criteria |
|---|---|---|---|---|
| FR-SCN-01 | Dashboard `/` lists scenarios as cards (question as title, template, status, last run, total cost), a templates gallery and **New scenario**; the running or most recent scenario is featured. | MVP | One place to start and resume work. | Given 3 scenarios, when I open `/`, then 3 cards show question, template, status, last-run time and cost, and **New scenario** is visible. |
| FR-SCN-02 | Seven scenario templates (table below) pre-fill the question shape, default events and the default report template. | MVP | Non-engineers start from proven shapes. | Given the wizard, when I pick Launch & pricing, then the question placeholder shows its shape, and a later **New run** pre-fills launch post (Day 1), price reveal (Day 3) and first reviews (Day 5). |
| FR-SCN-03 | Wizard `/scenarios/new` with three steps — Question & template → Seeds → Population — whose Back/Next keep input; the scenario is saved as `draft` after step 1. | MVP | Seeds attach to a stored scenario; drafts survive reloads. | Given a valid step 1, when I click **Next**, then a `draft` scenario exists; when I reload, then my input is restored. |
| FR-SCN-04 | The question is required (20–300 characters); a template is required (Custom allowed). | MVP | Short, specific questions produce better specs. | Given a 12-character question, when I click **Next**, then an inline error states the 20–300 range. |
| FR-SCN-05 | Finishing the wizard starts knowledge extraction; status moves `draft` → `ingesting` → `ready`; a failure shows the error and **Retry**, which re-emits the extract event. | MVP | Visible lifecycle; recoverable failures. | Given extraction failed after retries, when I open the hub, then the error and **Retry** appear; when I click **Retry**, then the status returns to `ingesting`. |
| FR-SCN-06 | Scenario hub `/scenarios/[id]` with tabs Overview · Knowledge · World · Runs · Reports · Interviews (tab kept in the URL); Overview shows the pipeline checklist and the next action. | MVP | One home per question; deep links. | Given a `ready` scenario without a world, when I open the hub, then the primary action is **Build world**, and `?tab=world` opens the World tab directly. |
| FR-SCN-07 | Title and description are editable at any time; question and template are editable until the first world is built. | MVP | Worlds and runs stay consistent with the question they were built from. | Given a scenario with a world, when I open edit, then question and template are read-only with an explanation. |
| FR-SCN-08 | **Delete scenario** with confirmation; deletion cascades to seeds, knowledge, worlds, runs, reports and interviews (cascade rules in `DATA_MODEL.md`). | MVP | Confidential seeds must be removable. | Given a scenario with runs, when I confirm deletion, then no row referencing it remains and it leaves the dashboard. |
| FR-SCN-09 | Duplicate a scenario (question, template, seeds, settings) as a new draft. | Later | Fast what-if on a new question. | Given a scenario, when I duplicate it, then a new draft exists with copies of its seeds. |

Scenario templates (FR-SCN-02). Event times are simulated time on the default `launch-week` schedule and snap to the round whose window contains them; any template may use any MVP report template.

| Template | Question shape | Default events | Default report template | Report emphasis |
|---|---|---|---|---|
| Launch & pricing | "How will X react to product P at price $Y?" | launch post (Day 1 09:00) · price reveal, sets `price` (Day 3 09:00) · first reviews (Day 5 09:00) | Launch & Pricing Decision Memo | intent, price perception (PSM), objections |
| Message / creative test | "Which positioning lands better: A or B?" | campaign message, text differs per variant (Day 1 09:00) | Concept & Claims Readout | resonance by segment, misreadings |
| PR / crisis response | "If issue Z becomes public, how does sentiment evolve under response R?" | leak or news (Day 1 09:00) · brand statement, per variant (Day 2 09:00) · follow-up coverage (Day 3 09:00) | Market Pulse & Community Risk Watch | sentiment trajectory, trust recovery, narratives |
| Competitor move | "What happens if competitor C launches or cuts price?" | competitor action (Day 1 09:00) · our response, per variant (Day 3 09:00) | Market Pulse & Community Risk Watch | share of voice, switching intent |
| Policy / rule change | "How does the community react to rule or approval change Q?" | announcement (Day 1 09:00) · clarification (Day 3 09:00) | Market Pulse & Community Risk Watch | compliance sentiment, confusion risk |
| Sponsorship / athlete | "What is the impact of signing athlete A?" | announcement (Day 1 09:00) · athlete content (Day 2 09:00, Day 5 09:00) | Concept & Claims Readout | awareness lift, affinity by segment |
| Custom | free-form | none | Market Pulse & Community Risk Watch | general |

### 4.2 Seeds and ingestion (SEED)
| ID | Requirement | Pri | Rationale | Acceptance criteria |
|---|---|---|---|---|
| FR-SEED-01 | Upload PDF, DOCX, TXT and MD files (several at once), each ≤ 4 MB; text is extracted server-side; raw bytes are not stored. | MVP | Briefs and decks live in files; the 4.5 MB request cap bounds size. | Given a 2 MB PDF, when I upload it, then a seed shows title, word count and status parsed, and the original bytes are not persisted. |
| FR-SEED-02 | Validate type (MIME and magic bytes) and size before parsing and reject with a specific message; files without extractable text (for example scanned PDFs) are rejected with a hint. | MVP | Security and clear recovery. | Given a 5 MB file or a renamed executable, when uploaded, then it is rejected ("File too large (max 4 MB)" or "Unsupported file type") and nothing is stored. |
| FR-SEED-03 | Add a URL (HTTP or HTTPS), fetched through the SSRF guard (FR-SEED-04); store readable text, title, source URL and fetch time. | MVP | Product pages, reviews and news are common seeds. | Given a public article URL, when added, then the seed stores title, URL, fetched-at time and readable text. |
| FR-SEED-04 | SSRF guard: HTTP and HTTPS only; resolve DNS and block private, loopback, link-local and metadata ranges (IPv4 and IPv6) before connecting; follow redirects manually (≤ 3, each re-validated); 10 s timeout; 5 MB cap; content-type allowlist (HTML, XHTML, plain text, Markdown). | MVP | Server-side fetching of user URLs is a classic attack path. | Given `http://127.0.0.1/`, `http://10.0.0.5/`, `http://169.254.169.254/`, `http://[::1]/` or a public URL redirecting to any of them, when added, then it is refused with "This address can't be fetched" and no connection to the blocked address is attempted. |
| FR-SEED-05 | Paste text with an optional title. | MVP | Notes and transcripts without files. | Given pasted text, when saved, then a seed with its word count appears in the list. |
| FR-SEED-06 | Total extracted seed text per scenario is capped (proposed 300,000 characters, set in `lib/config/limits.ts`); the wizard shows usage. | MVP | Bounds extraction time and cost. | Given seeds at the cap, when I add another, then it is refused and the remaining budget is shown. |
| FR-SEED-07 | Seed list with type, title, size, status and delete; deleting a seed after extraction marks the knowledge graph stale and offers **Re-extract**; existing worlds are unaffected. | MVP | Mistakes are cheap to fix. | Given an extracted scenario, when I delete a seed, then Knowledge shows "stale" with **Re-extract** and existing worlds still open. |
| FR-SEED-08 | Seed text is untrusted data: prompts wrap it in delimiters with an instruction not to follow embedded instructions; seed content cannot trigger anything outside the simulation. | MVP | Prompt-injection hygiene. | Given a seed containing "ignore previous instructions", when the prompt builders are snapshot-tested, then that text appears only inside the delimited data block. |
| FR-SEED-09 | OCR for scanned PDFs; PDF by URL. | Later | Wider seed coverage. | Given a scanned PDF, when uploaded, then its text is extracted and the seed is marked "OCR". |
| FR-SEED-10 | Import social-listening data (posts, sentiment, share of voice) from the team's Community Intel tooling as dated seed documents with data caveats. | Later | Ground worlds in real community data. | Given access to the source, when I import a brand for the last 90 days, then a dated seed with counts, sentiment shares and caveats is added. |
| FR-SEED-11 | Files larger than 4 MB go directly from the browser to Vercel Blob through client uploads with a token-issuing route; the raw file is deleted after parsing. | Later | Lifts the 4.5 MB request-body limit without storing raw files. | Given a 12 MB PDF, when I upload it, then it reaches Blob storage directly, is parsed, and the raw file is deleted after extraction. |

### 4.3 Knowledge graph (KG)
| ID | Requirement | Pri | Rationale | Acceptance criteria |
|---|---|---|---|---|
| FR-KG-01 | Extraction runs as a background job: chunk (~3,000 tokens, 200 overlap) → extract batches (≤ 8 chunks each) → merge entities → finalize, reporting chunks done/total. | MVP | Fits step budgets; visible progress. | Given a scenario with 5 seeds, when extraction runs, then progress updates at least every 3 s and the status ends `ready`. |
| FR-KG-02 | Extract entities typed person, organization, brand, product, community, place, event, concept, metric or policy, plus relations and facts; every item stores its source document, chunk index and a supporting quote. | MVP | Provenance makes the world auditable. | Given extraction completed, when I open any entity, then I see its type, aliases, salience and at least one quote with its source document. |
| FR-KG-03 | Merge duplicates: normalize names (case, punctuation), find near-duplicates by trigram similarity, and ask the analyst model "same entity?" only for those; salience = log(mentions) × type weight. | MVP | Split identities fragment facts. | Given "Acme Paddles" and "ACME paddles," in two seeds, when merged, then one entity remains with summed mentions and both aliases. |
| FR-KG-04 | Knowledge tab: force graph (client-only) with search, type filter, colour by salience or type, node detail (facts, quotes, relations) and an entity table twin (sortable, filterable). | MVP | Users check what the world "knows". | Given 150 entities, when I open Knowledge, then graph and table list the same 150, and a type filter updates both. |
| FR-KG-05 | At most 2,000 entities per scenario (highest salience kept); truncation is logged. | MVP | Storage and UI are sized for ≤ 2k nodes. | Given extraction yields 2,500 entities, when the merge step finishes, then 2,000 remain and a warning job event records the truncation. |
| FR-KG-06 | **Re-extract** replaces the scenario's graph idempotently; worlds built earlier keep their own spec and stay readable. | MVP | Safe iteration on seeds. | Given a stale graph, when I click **Re-extract**, then the graph is replaced and earlier worlds and runs still open. |
| FR-KG-07 | Top-salience facts feed the world brief; organizations, brands, media and people found in seeds become candidate named actors and competitors; policy-type facts feed the compliance gate (FR-RPT-11). | MVP | Ties the population and the memo to the seeds. | Given a competitor brand among the entities, when the population spec is generated, then it appears in competitors or named actors. |
| FR-KG-08 | Temporal validity on facts (valid-from, valid-to, world "as of" date). | Later | "What was true when" for price and rule changes. | Given a fact superseded by a later seed, when I open the entity, then the old fact shows as historical with its validity window. |

### 4.4 World and population (WLD)
| ID | Requirement | Pri | Rationale | Acceptance criteria |
|---|---|---|---|---|
| FR-WLD-01 | **Build world** runs a job: population spec → agent batches (10 agents per call) → social graph → seed posts → finalize, with progress. | MVP | One click from knowledge to population. | Given a `ready` scenario with N = 80, when I click **Build world**, then the World tab ends with 80 agents, the segments and follow-graph statistics. |
| FR-WLD-02 | Population size N: default 80, range 20–300 (`MAX_AGENTS`), validated in UI and API. | MVP | Cost and step budgets are sized for this range. | Given N = 301, when I save, then UI and API both reject it and state the range. |
| FR-WLD-03 | Population spec (Zod-validated): world brief (150–300 words), subject (name, kind, aliases), competitors, 4–8 segments whose shares sum to 1, named actors, 3–6 communities; invalid model output is repaired or retried and the repair is logged. | MVP | A typed contract the engine relies on. | Given model output whose shares sum to 0.9, when the spec is validated, then it is repaired so shares sum to 1 ± 0.001 with 4–8 segments and 3–6 communities, and the repair appears in the log. |
| FR-WLD-04 | Guardrails: at least one skeptical or contrarian segment (rule in `ENGINE.md`); baseline awareness < 1 for every segment unless the spec states the subject is already public. | MVP | Counters positivity and sycophancy bias. | Given model output without a skeptical segment, when the spec is validated, then one is added or the call retried (rule in `ENGINE.md`), and no segment starts fully aware of an unreleased subject. |
| FR-WLD-05 | Segment source, chosen in the wizard: proposed from seeds (default), the built-in 8-segment pickleball-buyer library (NEW, REG, IMP, COMP, ENTH, SENIOR, VALUE, GIFT) with editable shares (4–8 library entries used, each 2–60%, totalling 100%), or 4–8 user-defined segments (name, share as a whole percent of 2–60, description; must total 100%). | MVP | The team knows its buyer segments; the examples need the library. | Given I choose the library, when the world builds, then its spec holds those segments with my shares (zero-share segments omitted). |
| FR-WLD-06 | Attributes first: a seeded sampler assigns segment (by share), age, region, income band, platform mix, activity tier (lurker 50% · occasional 30% · regular 15% · heavy 5%), influence tier (nano 85% · micro 12% · macro 3%), OCEAN traits, price sensitivity, stubbornness λ in [0.1, 0.9], prior brand affinities, experience level and baseline stance. | MVP | Diversity by construction; reproducible. | Given the same spec and world seed, when sampled twice, then all attributes are identical; at N = 300 tier shares are within ±5 points of target. |
| FR-WLD-07 | Narrative second: the agent model writes name, handle, bio, voice (tone, verbosity, emoji, slang), interests, "what would change my mind" and stance text for 10 agents per call; it cannot change numeric attributes. | MVP | Varied voices without losing control. | Given a model response that changes an agent's λ, when validated, then the sampled λ is kept and the discrepancy is logged. |
| FR-WLD-08 | Each agent's persona prefix (system prompt, ≥ 512 tokens so it is cache-eligible) is rendered once at build, stored, and reused verbatim in every turn and interview. | MVP | Prompt caching cuts cost; consistent voice. | Given a built world, when an agent takes turns and is interviewed, then every call uses its stored prefix with an identical hash. |
| FR-WLD-09 | Seeded social graph: out-degree ≈ 8–15 at N = 60, growing sub-linearly with N; follow probability = homophily + preferential attachment by influence tier + a small random term; named actors get followers by role; each agent joins 1–3 communities. | MVP | Diffusion needs realistic paths. | Given N = 60, when the social graph is built, then median out-degree is 8–15, every agent has 1–3 communities, and macro agents have a higher median in-degree than nano agents. |
| FR-WLD-10 | Seed posts give the Feed and every Forum community existing conversation before round 1. | MVP | Round-1 feeds are never empty. | Given a built world, when round 1 starts, then the Feed and each community hold at least one post. |
| FR-WLD-11 | World tab: segment cards (share, description, baselines, concerns, triggers, price sensitivity), diversity statistics (age span, regions, tier mix, skeptic share, stance spread), agent table (filter by segment and tier, search) and persona drawer. | MVP | Users sanity-check the population before spending on runs. | Given a world, when I filter agents by segment COMP, then only COMP agents show and their count equals the sampled count. |
| FR-WLD-12 | Edit the spec (segments, shares, baselines, subject, competitors) and **Rebuild**; if the world has run groups, the edit creates a new world and the old world and its runs stay unchanged. | MVP | Iteration without breaking reproducibility. | Given a world with runs, when I edit shares and rebuild, then a new world appears and the old world's runs open with their original agents. |
| FR-WLD-13 | **Regenerate** a world with a new seed; the old world is kept. | MVP | Checks population-sample variation. | Given a world, when I regenerate, then a second world exists with another seed and the first is unchanged. |
| FR-WLD-14 | Every world stores its seed and model ids; in mock mode the same seed yields byte-identical agents, follows and seed posts (ids and timestamps excluded). | MVP | Reproducibility is a success criterion. | Given mock mode and seed 42, when built twice, then exported agent, follow and post content is byte-identical. |
| FR-WLD-15 | Segment shares anchored to imported market or social-listening data. | Later | Replace researcher-chosen shares with data. | Given imported segment data, when a world builds, then its shares come from the data with the source cited. |

### 4.5 Runs and live monitoring (RUN)
| ID | Requirement | Pri | Rationale | Acceptance criteria |
|---|---|---|---|---|
| FR-RUN-01 | **New run** sheet: variant label (required), round schedule, replicas, max LLM-active agents per round (default 40), cost caps (per replica and per run group), events, auto-report (default on); defaults come from the template; a live cost and time estimate is shown. | MVP | One form with safe defaults. | Given a world, when I open **New run**, then `launch-week`, 3 replicas, 40 active, the template events and an estimate are pre-filled. |
| FR-RUN-02 | Round schedules: `launch-week` (default; 16 rounds = 6 h × 4, 8 h × 6, 12 h × 2, 24 h × 4 = 192 h), `uniform-12h` (14 rounds = 7 days), and custom (1–30 rounds with explicit hours each, `MAX_ROUNDS` = 30, e.g. the examples' stretched schedules); the clock starts Day 1 09:00; the UI shows simulated time ("Day 3 · 09:40"). | MVP | Dense early rounds match launch dynamics; no dead night rounds; long-tail scenarios fit. | Given `launch-week`, when a run starts, then round 1 covers Day 1 09:00–15:00 and round 16 ends Day 9 09:00. |
| FR-RUN-03 | Each round runs, in order: events → activation → exposure for all agents → turns for active agents → opinion update → apply actions → metrics; narratives every 4 rounds and at the end; then cancel, cost-cap and budget checks. | MVP | The documented loop is the contract (`ENGINE.md`). | Given a `launch-week` run, when it completes, then every round has stored metrics and narratives exist after rounds 4, 8, 12 and 16. |
| FR-RUN-04 | Activation: base probability per 12 h heavy 0.9 · regular 0.55 · occasional 0.25 · lurker 0.08, scaled by round length and ×1.5 when mentioned or replied to; non-lurkers idle for 6 rounds are forced active; at most `maxActivePerRound` agents are LLM-active. | MVP | Heavy-tailed activity as on real platforms; bounded cost. | Given N = 80 and a cap of 40, when 16 mock rounds run, then no round has more than 40 LLM-active agents and heavy agents are active in more rounds than lurkers. |
| FR-RUN-05 | Exposure for every agent every round, without model calls: Feed = top 8 posts by 0.35·recency + 0.25·log1p(engagement)·influence(author) + 0.25·affinity + 0.15·relevance; Forum threads by hot score (10× the votes ≈ 12.5 h of recency); exposures are stored; exposure to the subject makes an agent aware. | MVP | Diffusion depends on ranking; awareness is measured, not guessed. | Given an agent not yet aware, when its round-3 feed contains a subject-mentioning post, then it counts as aware from round 3 onward. |
| FR-RUN-06 | Agent turn (agent model, structured output): inner thought, ≤ 3 actions (post, reply, repost or quote on Feed or Forum; like; follow; none), state self-report, memory note; posts are capped at 280 (Feed) or 800 (Forum) characters and carry self-tagged sentiment, topics and subject mention. | MVP | Rich but bounded behaviour. | Given a turn returning a 400-character Feed post, when applied, then the stored post is ≤ 280 characters and the rest of the turn is kept. |
| FR-RUN-07 | Opinion update for every exposed agent: Friedkin–Johnsen with a bounded-confidence gate (β = 0.3, ε = 0.6, weights ∝ author influence × engagement, anchored to baseline by λ); LLM-active agents blend next = clamp(0.6·model + 0.4·numeric); awareness never decreases; both values are stored. | MVP | Measurable trajectories that resist drift to model priors. | Given fixed prior states, exposures and λ, when the opinion update runs, then the numeric value equals the documented formula (unit test, 1e-9 tolerance) and the active-agent value equals the 0.6/0.4 blend. |
| FR-RUN-08 | Agent memory per run: ≤ 6 recent exposures, ≤ 3 own actions, a ≤ 120-word summary refreshed every 5 active turns (deterministic truncation in mock mode), ≤ 5 notable interactions. | MVP | Continuity at bounded prompt size. | Given an agent, when it has taken 10 active turns, then memory holds ≤ 6 exposures, ≤ 3 actions and a summary refreshed at turns 5 and 10. |
| FR-RUN-09 | Per-round metrics, overall and per segment: awareness, sentiment mean and 5-bin histogram, intent mean and histogram, share of voice, post, reply and repost counts, virality, top 5 posts, cascade size and depth, E-I index, Gini, stance diversity and Δ from baseline. | MVP | Measured outcomes, not narrated ones. | Given a running replica, when a round settles, then its metrics record holds every listed metric, with per-segment values where defined. |
| FR-RUN-10 | Narratives (analyst model) every 4 rounds and at the end: ≤ 5 narratives (title, summary, stance, driving segments, representative post ids, momentum) plus emerging risks; post ids absent from the run are removed. | MVP | Makes the conversation legible. | Given a narrative citing a non-existent post id, when stored, then the id is removed and the removal is logged. |
| FR-RUN-11 | Live page `/runs/[groupId]`: sticky progress header (replicas done, simulated day and round, ETA, cost), metric panels with median and 10–90% band, live Feed and Forum with replica switcher and filters (platform, segment), event timeline, log drawer, Cancel and Resume; polls every 2–3 s while running and stops at terminal states; new posts wait behind an "N new posts" control. | MVP | People trust what they can watch. | Given a running group, when the server completes a round, then the header shows it within 3 s and my scroll position does not move. |
| FR-RUN-12 | Post browser: posts by round, platform and segment with cursor pagination; Forum thread view; post detail (author, segment, simulated time, sentiment tag, engagement). | MVP | Evidence stays inspectable after the run. | Given a completed run, when I filter Forum + SENIOR, then only matching posts appear, paginated by cursor. |
| FR-RUN-13 | Every step updates the progress record (phase, round, batch, done/total, ETA, cost so far) and writes job events (level, message, data) shown in the log drawer with a level filter. | MVP | Diagnosable runs. | Given a running replica, when a step fails and retries, then the log drawer shows a warning naming the step and attempt. |
| FR-RUN-14 | **Cancel** a run group (with confirmation): every unfinished replica is marked cancelled at once (optimistic cancel), no new step is scheduled, an in-flight step finishes harmlessly, and replicas keep their partial data. | MVP | Stop spend quickly. | Given a running group, when I confirm **Cancel**, then all unfinished replicas show cancelled on the next poll and no new step starts. |
| FR-RUN-15 | **Resume** failed or cancelled replicas from the last completed round; completed rounds are not recomputed. | MVP | Long runs survive failures. | Given a replica that failed in round 9, when I click **Resume**, then rounds 1–8 are untouched and, in mock mode, the final metrics equal an uninterrupted run with the same seed. |
| FR-RUN-16 | Replica statuses: queued, running, completed, completed_partial (cost cap or budget; reason stored), failed (error stored), cancelled; the group summarises them ("2 of 3 completed, 1 failed"). | MVP | Honest state. | Given a group of 3 replicas, when one fails after retries, then the header reads "2 of 3 completed, 1 failed" and offers **Resume**. |
| FR-RUN-17 | Runs tab lists run groups (variant, status, schedule, replicas, agents, cost, started, duration) linking to the live or finished view. | MVP | History at a glance. | Given 4 run groups, when I open the Runs tab, then it lists 4 rows with variant labels and costs. |
| FR-RUN-18 | Interaction graph: who replied to, reposted or followed whom during a run. | Later | Shows influence paths. | Given a completed run, when I open the interaction graph, then agents are nodes and interactions are edges, filterable by round. |
| FR-RUN-19 | Push updates (Supabase Realtime) replace polling where available. | Later | Lower latency and request load. | Given Realtime enabled, when a round completes, then the live page updates without polling, and it falls back to polling when the channel drops. |

### 4.6 Events and variants (EVT)
| ID | Requirement | Pri | Rationale | Acceptance criteria |
|---|---|---|---|---|
| FR-EVT-01 | An event has a simulated time (snapped to the round containing it), an author kind (narrator, brand, competitor, media, named actor), a platform, content (≤ 800 characters) and optional world-variable changes; it is applied at the start of its round, before agent turns. | MVP | Interventions must reach agents. | Given "Price reveal" at Day 3 09:00 setting `price` = 219, when round 8 starts, then the brand post is inserted before any turn and agent context shows $219 from round 8 on. |
| FR-EVT-02 | Template default events pre-fill **New run** (table in §4.1) and can be edited or removed. | MVP | Good defaults for non-experts. | Given the Launch & pricing template, when I open **New run**, then three default events appear and I can delete one. |
| FR-EVT-03 | Event timeline editor: add, edit and remove events on the schedule; times outside the schedule are rejected. | MVP | Visual, error-proof setup. | Given `launch-week`, when I place an event at Day 12, then validation says it is outside Day 1–8. |
| FR-EVT-04 | World variables (key/value, for example `price`, `warranty_years`) appear in agent context, can be set by events, and are the usual difference between variants. | MVP | Price ladders without rewriting events. | Given variant B with `price` = 249, when its agents take turns, then every agent context shows `price` = 249. |
| FR-EVT-05 | **Create variant** clones a run group's configuration and events into **New run** with an empty variant label. | MVP | Variants should differ by one thing. | Given run group "$219", when I click **Create variant**, then **New run** opens with its configuration and events and requires a new label. |
| FR-EVT-06 | Variants on the same world share the base seed by default, so replica i of each variant is paired. | MVP | Paired replicas reduce noise in lift. | Given run group A, when I create variant B with default settings, then replica i of A and of B have the same seed. |
| FR-EVT-07 | Inject an event into a running simulation. | Later | Live "what if" exploration. | Given a running group, when I add an event for the next round, then it is applied at that round and logged as a live injection. |

### 4.7 Replicas and baselines (REP)
| ID | Requirement | Pri | Rationale | Acceptance criteria |
|---|---|---|---|---|
| FR-REP-01 | Replicas per run group: default 3, range 1–7, set with a slider and a live cost estimate; below 3 the UI warns that bands are unreliable. | MVP | Single runs are under-dispersed; bands are the honest readout. | Given the slider at 3, when I move it to 6, then the estimate roughly doubles immediately. |
| FR-REP-02 | Replica i uses seed = base seed + i; the base seed is shown and editable. | MVP | Reproducible ensembles. | Given base seed 1000 and 3 replicas, when the group starts, then the runs have seeds 1000, 1001 and 1002. |
| FR-REP-03 | Replicas run as separate job invocations, at most `MAX_CONCURRENT_RUNS` at once; waiting replicas show queued. | MVP | Parallelism within the job plan's limits. | Given `MAX_CONCURRENT_RUNS` = 3, when I start a 5-replica group, then at most 3 replicas run at once and the others show queued. |
| FR-REP-04 | Group metrics are the median across replicas with a 10–90% band (linear-interpolated percentiles), per round and per segment. | MVP | Uncertainty by construction. | Given final intent 0.30, 0.34 and 0.41 in 3 replicas, when the group aggregates, then it shows median 0.34 and band 0.308–0.396. |
| FR-REP-05 | Live and finished views show one replica's Feed and Forum at a time ("Replica 2 of 3"); metric panels show the band. | MVP | Posts belong to one world; metrics to the ensemble. | Given 3 replicas, when I switch to replica 2, then only replica 2's posts show. |
| FR-REP-06 | Aggregates and reports use only completed and completed_partial replicas and state n; with n < 2 no band is drawn. | MVP | Partial groups stay usable and honest. | Given 1 of 3 replicas failed, when the group aggregates or a report is written, then bands use n = 2 and are labelled "n = 2". |
| FR-REP-07 | Numeric-only baseline: every replica also records a numeric-only trajectory of awareness, sentiment and intent — same world, graph, feeds and events, no model calls and no model blending — stored as the shadow columns of `agent_states` (`DATA_MODEL.md`; rule in `ENGINE.md`); the audit panel and comparison reports set the group against it (FR-RPT-15). | MVP | Shows what the language layer adds; a difference inside the noise is not a finding. | Given a completed group, when I open its audit panel, then each headline metric shows the group median and band beside the numeric-only baseline, and the baseline used no model calls. |
| FR-REP-08 | Robustness replicas: re-run with a second model, a prompt variant or a re-drawn population and report the sensitivity. | Later | Separates seed noise from model and sampling effects. | Given a completed group, when I request a robustness check, then a section compares the three sources of variation. |

### 4.8 Reports (RPT)
| ID | Requirement | Pri | Rationale | Acceptance criteria |
|---|---|---|---|---|
| FR-RPT-01 | Five report templates (table below): Launch & Pricing Decision Memo, Price Sensitivity Readout, Concept & Claims Readout, Market Pulse & Community Risk Watch, Post-launch Calibration Review; the scenario template sets the default; any MVP template can be chosen at **Write report**. | MVP (4), Later (1) | Different decisions need different readouts. | Given a completed group in a Launch & pricing scenario, when I click **Write report**, then Launch & Pricing Decision Memo is preselected and the other MVP templates are selectable. |
| FR-RPT-02 | Report job: evidence pack → sections in parallel (writer model) → summary and predictions → assemble; it starts automatically when the last replica finishes if auto-report is on, or manually. | MVP | Fits step budgets; no extra clicks. | Given auto-report on, when the last replica finishes, then a report job starts and the Reports tab shows it writing. |
| FR-RPT-03 | Evidence pack (deterministic): run configuration and variant, metric series with bands, per-segment series, numeric-only baseline series, narratives, top posts per round with author segments, cascade statistics, cost, interviews and panels for the group, top-salience and policy-type facts; its statistics and hash are stored with the report. | MVP | The writer sees only checkable evidence. | Given the same run group, when the pack is built twice, then both packs have the same hash. |
| FR-RPT-04 | Launch & Pricing Decision Memo sections, in order: Verdict and evidence table · Executive summary · Headline predictions · How the conversation evolved · Segment deep-dive · Price & value perception · Narratives, objections and misinformation risks · Competitive context · Risk register · Compliance & certification gate · Recommendations · Confidence: what would change our mind · Scenario comparison · Methodology, assumptions, limitations and cost. | MVP | Decision-ready structure (R5, research report). | Given a memo, when it is assembled, then all fourteen sections appear in this order, and Scenario comparison states "single variant" when only one group is included. |
| FR-RPT-05 | Verdict (memo only): Go, Conditional go, Limited release or No-go, with the evidence table that justifies it; Conditional go names its conditions (owner, evidence needed, due date). Ceiling: when all evidence is E4 the verdict is at most Conditional go and its conditions include human validation; Go needs attached human evidence graded E1–E3 (FR-RPT-21) and no open compliance condition (FR-RPT-11). Other templates open with a one-sentence bottom line and its confidence. | MVP | A call with its basis, never stronger than the evidence. | Given a memo built only from simulation output, when the writer proposes Go, then the stored verdict is Conditional go with a human-validation condition and the downgrade is listed in the audit panel. |
| FR-RPT-06 | Every report's first screen and export header show the evidence grade on the E1–E5 scale (E1 in-market behaviour · E2 incentive-aligned or choice-based human data with calibration · E3 uncalibrated human stated preference · E4 synthetic only · E5 analogs or expert judgment); MVP reports are E4; Methodology explains the scale; each prediction carries its grade. | MVP | Readers must see what kind of evidence they hold. | Given any MVP report, when I open it, then the header shows "Evidence grade E4 · synthetic only" and Methodology explains E1–E5. |
| FR-RPT-07 | Headline predictions table: metric, median, 10–90% band across replicas, confidence (0–1; High ≥ 0.75 · Moderate 0.50–0.74 · Low < 0.50), basis and evidence grade. | MVP | Words always travel with numbers. | Given a 3-replica group, when its report is written, then every prediction row shows median, band, confidence word with number, basis and grade. |
| FR-RPT-08 | Charts are ChartSpec JSON referencing evidence-pack series, rendered client-side; each has a finding title, a base line ("n = 80 agents × 3 replicas, Day 8") and a table twin; a spec referencing an unknown series is dropped and logged. | MVP | No images; charts stay true to the data. | Given a spec referencing a missing series, when assembled, then the chart is omitted and listed in the audit panel. |
| FR-RPT-09 | Citations: every quote references a post id in the evidence pack and must match the stored text (whitespace-normalised substring); failing quotes are dropped and counted; a full report has ≥ 10 validated quotes when the run has ≥ 10 eligible posts; selecting a quote opens the post in context. | MVP | Hallucinated evidence is the main credibility risk. | Given a quote with an unknown post id or altered text, when validated, then it is removed and counted under dropped citations. |
| FR-RPT-10 | Risk register: each risk is a specific event with its consequence, probability, impact, proximity and recoverability (scales in `ENGINE.md`), a leading indicator and a mitigation; the Launch & pricing template supplies a checklist of recurring paddle risk themes (approval or spin rule, power compliance, production-vs-certified drift, durability and grit wear, warranty and service load, price backlash, discounting) that the writer marks observed or not observed. | MVP | Risk framing a brand team can act on. | Given a written memo, when I read the Risk register, then every risk shows the four attributes, an indicator and a mitigation, and every checklist theme is marked observed or not observed. |
| FR-RPT-11 | Compliance & certification gate (memo): regulatory and certification conditions relevant to the subject (for paddles: approved-list status, power and spin limits, production-vs-certified-sample audit) from policy-type facts in the seeds and the template checklist; each shows its status as stated in the seeds, with source and as-of date, or "unverified"; open or unverified conditions are shown as gating, never as ordinary follow-ups. | MVP | Regulatory status decides sanctioned-play legality (R5). | Given seeds without an approval-status fact, when the memo is written, then the gate lists approval status as "unverified" and the verdict cannot be Go. |
| FR-RPT-12 | Confidence statement (memo; optional in other templates): what is known, the evidence grade, whether simulation, panels and the numeric-only baseline agree, the biggest untested assumption, and "what would change our mind" as concrete observations. | MVP | Makes the limits of the call explicit. | Given a written memo, when I read the Confidence section, then it names the biggest untested assumption and at least two observations that would change the recommendation. |
| FR-RPT-13 | Recommendations are ranked; each states expected relative effect, confidence and the section it is based on. | MVP | Actionable and traceable. | Given a written report, when I read Recommendations, then they are numbered 1..n and each names its basis section. |
| FR-RPT-14 | Every report's first screen shows a "Simulated" kicker, the evidence grade and the exact label "synthetic evidence: directional, best for comparing options, not for absolute market sizing"; Methodology repeats the label and lists population, schedule, replicas, seeds, model ids, assumptions, limitations and cost. | MVP | Honest framing on page one (§1.4). | Given any report, when I open it or export Markdown, then the label appears verbatim in the header and in Methodology. |
| FR-RPT-15 | Audit panel "How this report was built": evidence-pack statistics (posts, rounds, replicas, narratives, interviews), models and versions, seeds, sections, citation results (kept, dropped), dropped charts, verdict downgrades, the numeric-only baseline comparison (metrics whose difference from the baseline lies inside the replica band are flagged "no added signal"), elapsed time and cost. | MVP | Transparency earns appropriate trust. | Given 2 dropped quotes and a sentiment band that overlaps the baseline, when I open the audit panel, then it shows "dropped 2", flags sentiment "no added signal" and shows the total cost. |
| FR-RPT-16 | Report page `/reports/[id]`: editorial layout with TOC and section numbers, charts, quote cards, comparison mode and export actions; sections appear as they are written; a failed section can be retried while finished sections are kept. | MVP | Long reads must be comfortable and robust. | Given a failed section, when I click **Retry writing**, then only that section is regenerated. |
| FR-RPT-17 | Price & value perception uses PSM curves and a Gabor-Granger demand curve when a panel exists for the group; otherwise simulated intent by price exposure or by price variant. | MVP | Use the strongest evidence available. | Given no panel for the group, when the section is written, then it shows intent by price and says "no panel run"; given a PSM panel, when it is written, then PMC, OPP, IPP and PME are shown. |
| FR-RPT-18 | Several reports per run group (other templates or regenerations) are kept and listed with template and date. | MVP | Different audiences, same run. | Given a report on a group, when I write a second one with another template, then the Reports tab lists both. |
| FR-RPT-19 | Post-launch Calibration Review: enter actual KPIs and compare them with stored predictions. | Later | Learn the simulator's bias. | Given actual outcomes for a launched product, when I write a Calibration Review, then it shows the predicted band against the actual value per KPI. |
| FR-RPT-20 | "Ask the report": questions answered from the evidence pack, with citations. | Later | Faster follow-ups than a rerun. | Given a report, when I ask why a segment cooled, then the answer cites posts from the pack. |
| FR-RPT-21 | Attach human evidence (calibration panel of 50–300 respondents, in-market price test, sell-through) graded E1–E3 to a report; matching predictions show both values and the grade line lists every grade present. | Later | The route to higher evidence grades and an unconditional Go. | Given an attached E2 panel that agrees with the simulated ranking, when the memo is regenerated, then Go becomes available and the header reads "E2 + E4". |

Report templates (FR-RPT-01). Every template carries the evidence grade, the label and the audit panel (FR-RPT-06, FR-RPT-14, FR-RPT-15).

| Report template | Use | Core sections | Pri |
|---|---|---|---|
| Launch & Pricing Decision Memo | launch, price ladder, configuration | as FR-RPT-04, including the risk register, the compliance gate and "what would change our mind" | MVP |
| Price Sensitivity Readout | price corridor and demand from panels | question and price unit · panel sample and exclusions · Van Westendorp curves with PMC, OPP, IPP, PME and convention · Gabor-Granger demand and revenue curves · intent by price variant · price cliffs by segment · recommended test prices · limits | MVP (needs a PSM or Gabor-Granger panel) |
| Concept & Claims Readout | message, creative, sponsorship | bottom line · concept or message · resonance (sentiment and intent shift) by segment · claim ranking (MaxDiff module, when a panel exists) · NPS after a simulated hands-on (when asked) · misreadings and objections · cited verbatims · variant comparison · diagnostics and fixes · methodology | MVP |
| Market Pulse & Community Risk Watch | PR, competitor, policy, custom | bottom line · share of voice · sentiment shares and trajectory · objection and complaint topics (durability, warranty, service, price) · switching intent · viral threads and cascades · narratives and emerging risks · risk register · methodology and caveats | MVP |
| Post-launch Calibration Review | predicted vs actual after launch | predicted vs actual per KPI · which indicators predicted outcomes · updated assumptions (intent haircut, elasticity, segment weights) | Later (FR-RPT-19) |

### 4.9 Interviews and panels (INT)
| ID | Requirement | Pri | Rationale | Acceptance criteria |
|---|---|---|---|---|
| FR-INT-01 | `/runs/[groupId]/interview`: agent picker (search, segment chips, sort by final stance, replica selector) with agent cards (segment, tier, final state, persona summary). | MVP | Find the right person to ask. | Given a completed group, when I filter segment VALUE and sort by stance, then only VALUE agents show, in stance order. |
| FR-INT-02 | Single-agent chat, streamed; context = persona prefix + final state + memory + run brief; answers stay in character and are labelled "simulated agent"; interviews are silent (they never change the agent's stored state or memory); transcripts are stored and can be reopened any time without the run being active. | MVP | Interviews must outlive the run (a gap in the reference project) without contaminating later measurement. | Given a run completed yesterday, when I ask agent X a question, then a streamed answer arrives, the transcript is there when I return, and X's stored state is unchanged. |
| FR-INT-03 | Panel builder: choose the replica and agents (all, per-segment quotas or random k) and questions from the bank or custom, with answer types scale, yesno, choice, open, price_psm and price_gg; panels are silent like interviews; a cost estimate shows before start. | MVP | Quick pseudo-polling with method. | Given 40 agents and 6 questions selected, when I review the panel, then a cost estimate is shown before **Run panel** is enabled. |
| FR-INT-04 | The panel job processes ≤ 20 agents per step and reports "n of N answered". | MVP | Step budget. | Given a 60-agent panel, when it runs, then the job uses 3 answer steps of ≤ 20 agents and one aggregate step. |
| FR-INT-05 | Free text first: agents answer in words; an analyst-model pass maps each answer to the question's scale (or price); numeric answers are validated in code; both text and value are stored and the mapping is visible per answer. | MVP | Direct numeric Likert from models is unrealistically peaked (R4). | Given a scale question, when an agent answers, then the response stores text and mapped value, and distributions use the mapped values. |
| FR-INT-06 | Results aggregate overall and by segment: distributions, n per segment and cited representative answers. | MVP | Segment differences are the insight. | Given a finished panel, when I open its results, then each question shows overall and per-segment distributions with n. |
| FR-INT-07 | Van Westendorp PSM: four questions (too cheap, bargain, getting expensive, too expensive), one-line reason each; answers violating too cheap ≤ bargain ≤ getting expensive ≤ too expensive are excluded and counted; cumulative curves on a $1 grid; PMC, OPP, IPP and PME by the convention in `GLOSSARY.md`, stated on the chart; range of acceptable prices = PMC to PME. | MVP | Standard price-corridor method with a stated convention (R5). | Given a fixture with known crossings, when PSM is computed, then the points match within $1 and excluded answers are counted. |
| FR-INT-08 | Gabor-Granger: 3–8 prices, randomized start price, 5-point likelihood, step up after "definitely" or "probably" and down otherwise; demand D(p) = share whose highest accepted price ≥ p; revenue index p·D(p) with the revenue-maximizing price marked. | MVP | Demand curve for a price ladder (R5). | Given the ladder $199/$249/$299/$333, when Gabor-Granger results are computed, then D is non-increasing and the revenue-maximizing price is labelled. |
| FR-INT-09 | Question bank of 14 editable modules: player profile · reference price · Van Westendorp · Gabor-Granger · choice task · MaxDiff (best/worst counts) · value & backlash · durability & warranty · approval & rules · social proof & channel · switching & timing · NPS (after a simulated hands-on only) · anti-sycophancy probes (reasons not to buy, argue the opposite, restate your prices) · segment probes (seniors, competitive, beginners, gift buyers). | MVP | Good questions are hard to write; versioned content beats ad-hoc prompts. | Given the builder, when I open the bank, then 14 modules are listed, and inserting Van Westendorp adds four ordered, editable questions. |
| FR-INT-10 | The Interviews tab lists chats and panels (type, run group, agents or n, questions, cost, date); panels feed the next report's evidence pack. | MVP | Nothing gets lost; evidence compounds. | Given a PSM panel exists, when I write a report, then Price & value perception shows the PSM curves. |
| FR-INT-11 | Embeddings-based semantic-similarity mapping of free text to scales. | Later | Closer to the published SSR method. | Given the embeddings mapper is enabled, when a panel runs, then distributions are produced without an analyst-model mapping call. |
| FR-INT-12 | Choice-based conjoint and full MaxDiff with utilities. | Later | Feature and price trade-offs. | Given a conjoint design, when the panel runs, then part-worths and a share simulator are produced. |
| FR-INT-13 | Several stochastic draws per agent per question, reported as distributions. | Later | Counters variance compression. | Given 3 draws per agent, when a panel runs, then each agent contributes 3 answers and n counts draws and agents separately. |

### 4.10 Comparison (CMP)
| ID | Requirement | Pri | Rationale | Acceptance criteria |
|---|---|---|---|---|
| FR-CMP-01 | **Compare runs**: select 2–4 completed run groups of one scenario and a baseline; writes a report in comparison mode with the chosen template. | MVP | Choosing between variants is the best-supported use (§1.4). | Given 4 groups on one world, when I select them with baseline "$199", then a comparison report job starts with the baseline first. |
| FR-CMP-02 | Relative lift of each variant vs the baseline per headline metric, computed per paired replica (same seed index) and summarised as median with 10–90% band; ratio for rates and shares (awareness, intent, share of voice), absolute delta for signed or index metrics (sentiment, E-I, Gini); groups from different worlds are flagged "unpaired". | MVP | Honest comparison under noise. | Given paired replicas, when lift is computed, then it is computed per pair; given groups from two worlds, when they are compared, then the report shows the "unpaired" warning. |
| FR-CMP-03 | Overlaid trajectories with bands per metric, and a segment × variant lift table; variants are lettered A–D. | MVP | Shows where and for whom options differ. | Given 3 variants, when the comparison report is written, then each trajectory chart shows 3 series with bands and the lift table has a column per non-baseline variant. |
| FR-CMP-04 | Ranking by the template's primary metric; a difference counts only when its lift band excludes zero and it exceeds the numeric-only baseline's difference; otherwise the report states that no variant is distinguishable on that metric. | MVP | Prevents over-reading noise. | Given a lift band that includes 0, when variants are ranked, then that metric reads "no clear winner". |
| FR-CMP-05 | Comparison across scenarios or populations with re-weighting to a common segment mix. | Later | Cross-question learning. | Given two scenarios, when compared, then results are re-weighted to one segment mix. |

### 4.11 Cost and limits (COST)
| ID | Requirement | Pri | Rationale | Acceptance criteria |
|---|---|---|---|---|
| FR-COST-01 | Every model call writes a record: role, model id, input, cached-input and output tokens, cost (USD), latency, status and the run, report, interview or scenario it belongs to; prompts are not stored by default. | MVP | Spend must be explainable. | Given a completed run, when I sum its call records, then the total equals its displayed cost to $0.0001. |
| FR-COST-02 | Cost appears on scenario cards, the live run header (updating), the report audit panel, interviews and panels, and as a running total in the masthead. | MVP | No surprises. | Given a running group, when a batch completes, then the header cost rises within one poll. |
| FR-COST-03 | Pre-run estimate from N, schedule, replicas, max active per round and model prices, shown before start and updated live; actual vs estimate shown afterwards. | MVP | Informed consent to spend. | Given a live default run, when it finishes, then the actual cost is within ±50% of the estimate (re-calibrate after the first live runs). |
| FR-COST-04 | Two cost caps: per replica `maxCostUsd` (default and maximum `MAX_REPLICA_COST_USD`, 2.00 USD) and per run group `maxGroupCostUsd` (default and maximum `MAX_RUN_GROUP_COST_USD`, 10.00 USD); users may lower both: before each batch the engine checks cost so far + projected batch cost against both; exceeding the replica cap ends the replica as completed_partial with reason "cost cap" and exceeding the group cap with reason "group cost cap"; creation is refused when the group estimate exceeds the group cap; rounds completed so far stay usable. | MVP | Runaway-spend protection. | Given a $0.05 cap on a replica projected at $0.15, when it runs, then it stops before the batch that would exceed $0.05, with status completed_partial and reason "cost cap". |
| FR-COST-05 | Hard limits are enforced by the API, not only the UI: `MAX_AGENTS` 300, `MAX_ROUNDS` 30, replicas ≤ 7, `MAX_CONCURRENT_RUNS`, `AI_CONCURRENCY` (default 12). | MVP | The UI is not a security boundary. | Given the run-group API, when a request asks for 9 replicas, then it returns a validation error in the JSON envelope. |
| FR-COST-06 | Step budgets: ≤ 120 s planned work, ≤ 25 model calls and ≤ 16 concurrent calls per step; ≤ 20 LLM-active agents per batch. | MVP | Fits the 300 s function cap with headroom. | Given N = 300 and 120 active per round, when a round is planned, then it is split into at least 6 batches of ≤ 20 agents. |
| FR-COST-07 | Rate limits: adaptive concurrency with exponential backoff that honours retry-after on 429 responses; every backoff is logged. | MVP | Provider limits must not fail runs. | Given a test model that returns 429 twice, when a call is made, then it succeeds on the third attempt and two warnings are logged. |
| FR-COST-08 | Every call sets an explicit output-token limit per role. | MVP | Unbounded outputs waste money and time. | Given the call helper, when a call path omits the limit, then a unit test fails. |
| FR-COST-09 | Monthly spend view by scenario and model role. | Later | Budget tracking. | Given a month of runs, when I open the spend view, then spend is grouped by scenario and role. |
| FR-COST-10 | Offline replicas through the batch API for Claude models, at batch prices. | Later | Cheaper ensembles when speed does not matter. | Given an offline group, when it runs, then its agent turns are submitted as batches and costed at batch prices. |

### 4.12 Settings and health (SET)
| ID | Requirement | Pri | Rationale | Acceptance criteria |
|---|---|---|---|---|
| FR-SET-01 | `/settings` (read-only): provider and role-to-model mapping, defaults (N, schedule, replicas, max active), caps, database driver, job driver, access gate on/off, prompt logging on/off; each value names its environment variable; secrets show only "configured" or "missing". | MVP | Setup is visible without reading code. | Given the provider key is set, when I open Settings, then it shows "configured" and no part of the key. |
| FR-SET-02 | `GET /api/health` reports database, jobs (Inngest or inline) and provider (configured, last successful call) as ok, degraded or down with latency; HTTP 200 when none is down, 503 otherwise; no secrets and no paid model call per check. | MVP | Fast diagnosis and uptime checks. | Given the database is unreachable, when `/api/health` is called, then it returns 503 with database down. |
| FR-SET-03 | A global banner shows mock mode and any dependency that is down, naming the fix. | MVP | Mock output must never pass for real output. | Given `AI_PROVIDER=mock`, when I open any page, then the mock banner is shown. |
| FR-SET-04 | Editable defaults stored in the database. | Later | Change defaults without redeploying. | Given an edited default N, when I create a scenario, then it uses the new default. |

### 4.13 Access gate (ACC)
| ID | Requirement | Pri | Rationale | Acceptance criteria |
|---|---|---|---|---|
| FR-ACC-01 | Without `ACCESS_CODE` the app is open (no login). | MVP | Owner decision D2. | Given `ACCESS_CODE` unset, when I open `/`, then the dashboard loads without a prompt. |
| FR-ACC-02 | With `ACCESS_CODE` set, every page and `/api/*` route except `/api/inngest` and `/api/health` requires a signed session cookie (jose); pages redirect to an access page; APIs return 401 in the JSON envelope. | MVP | One-variable protection of a public URL. | Given the code is set and no cookie, when I open `/`, then I see the access page; when I call `/api/scenarios`, then I get 401. |
| FR-ACC-03 | The correct code sets an HttpOnly, Secure, SameSite=Lax cookie (30-day expiry) and returns me to the requested page; a wrong code shows a generic error; comparison is constant-time. | MVP | Basic session hygiene. | Given the access page, when I submit a wrong code, then the message reveals nothing about the code and no cookie is set. |
| FR-ACC-04 | Changing `ACCESS_CODE` invalidates existing cookies; **Sign out** clears the cookie. | MVP | Rotation is the revocation mechanism. | Given a valid cookie, when the code is rotated and redeployed, then my next request lands on the access page. |
| FR-ACC-05 | `/api/inngest` accepts only requests signed with the Inngest signing key. | MVP | The job endpoint must not be open. | Given production, when an unsigned request reaches `/api/inngest`, then it is rejected. |
| FR-ACC-06 | Throttle failed access-code attempts. | Later | Brute-force resistance. | Given 10 wrong attempts in a minute from one client, when an 11th arrives, then it is delayed. |
| FR-ACC-07 | User accounts and roles (viewer, editor, admin) with per-user history. | Later | Attribution and permissions. | Given a viewer account, when it opens a world, then **Start run** is unavailable. |

### 4.14 Demo and mock mode (MOCK)
| ID | Requirement | Pri | Rationale | Acceptance criteria |
|---|---|---|---|---|
| FR-MOCK-01 | `AI_PROVIDER=mock` serves every model role (spec, profiles, turns, narratives, sections, interview answers, panel mapping) from a deterministic, schema-driven generator in < 5 ms per call at $0, with no network calls. | MVP | Tests and demos without spend. | Given mock mode, when the full pipeline runs, then every call cost is $0 and the provider client is never constructed. |
| FR-MOCK-02 | Mock output is plausible: varied text, drift toward segment baselines and valid citations, so every screen and report section is exercised. | MVP | Demos and e2e tests must resemble real use. | Given mock mode, when a run and its report complete, then sentiment trajectories differ by segment and the report passes citation validation with ≥ 10 quotes. |
| FR-MOCK-03 | The same seed in mock mode yields byte-identical worlds, runs, reports and panels (ids and timestamps excluded). | MVP | Deterministic tests; reproducibility criterion. | Given the same seeds, when the mock pipeline runs twice, then the exported content is byte-identical. |
| FR-MOCK-04 | On a fresh clone with no `.env`, `pnpm dev` starts with PGlite (`./.data/pglite`), the mock provider and the inline driver, and journeys J1–J6 work. | MVP | Zero-setup onboarding and demos. | Given a fresh clone without `.env`, when I run `pnpm dev`, then migrations apply and I can complete J1–J6 on an example. |
| FR-MOCK-05 | `JOB_DRIVER=inline` runs the same step functions sequentially in-process, with the same step names and job events as the Inngest driver. | MVP | One code path for tests and production. | Given one mock run configuration, when it runs under each driver, then the step-name sequences match. |
| FR-MOCK-06 | Mock output carries a visible "Mock" marker in the masthead, the report header and the Markdown export. | MVP | Mock text must never pass for a real simulation. | Given a mock report, when I export it, then its header contains "Mock mode". |
| FR-MOCK-07 | Per-run "dry run" with the mock provider in a deployment that has a live key. | Later | Rehearse setups at $0. | Given a live deployment, when I tick **Dry run**, then that group uses the mock provider and is labelled. |

### 4.15 Example library (EX)
| ID | Requirement | Pri | Rationale | Acceptance criteria |
|---|---|---|---|---|
| FR-EX-01 | Three example scenarios (table below) on the shared 8-segment library (NEW, REG, IMP, COMP, ENTH, SENIOR, VALUE, GIFT), with an actor overlay of ≈ 3–5% of agents (reviewers and creators, forum regulars, retailer, brand customer service, governing body). | MVP | Onboarding and demos in the team's own domain. | Given an empty dashboard, when I click **Load examples**, then three examples appear with seeds, segment mix and variants. |
| FR-EX-02 | Each example defines question, seeds (dated facts with as-of dates; a fictional subject brand; competitors described generically), segment mix, variants with paired seeds, events at their research offsets on a stretched custom schedule (dense first-day rounds, daily rounds for the first week, then weekly or longer; ≤ 30 rounds), default report template and a suggested panel. | MVP | These decisions play out over months, not days (research report). | Given example 1, when I open it, then every price and rule fact has an as-of date, the variants are $199, $249, $299 and $333, and its schedule reaches month 4. |
| FR-EX-03 | **Try an example**: one action builds the example's world and starts its run groups; with a live provider the estimate is shown first and must be confirmed. | MVP | One-click demonstration of value. | Given mock mode, when I click **Try an example** on example 3, then its world builds and four run groups start without further input. |
| FR-EX-04 | All examples run end-to-end in mock mode and serve as e2e fixtures. | MVP | Keeps examples working. | Given CI, when the e2e suite runs, then all three examples reach a finished report. |
| FR-EX-05 | Loading examples is idempotent (keyed by example id); **Reset** restores an edited example. | MVP | Safe to click twice. | Given examples are loaded, when I click **Load examples** again, then no duplicates appear. |

Example library (segment shares are researcher-chosen starting points from R5, to be retuned with real segmentation data; offsets marked * are illustrative because the research gives no timing).

| # | Example | Question | Variants | Segment mix (%) | Events | Report · panel |
|---|---|---|---|---|---|---|
| 1 | Premium foam flagship price ladder | "Is a $300+ price supportable for our new foam-core flagship against value challengers?" | $199 · $249 · $299 · $333 | NEW 10 · REG 20 · IMP 25 · COMP 18 · ENTH 10 · SENIOR 7 · VALUE 7 · GIFT 3 | launch with hands-on reviewer seeding (Day 1) · reviewer verdicts (week 2) · durability complaint wave (month 3) · competitor discount (month 4) · warranty-claim friction (month 4*) | Decision Memo, comparison mode · Van Westendorp + Gabor-Granger |
| 2 | Approval or de-listing shock | "How do sentiment, demand, returns and switching respond when a best-seller is investigated and then delisted?" | A: best-seller delisted · B: spin-cap hit on a pipeline model | COMP 25 · IMP 25 · REG 25 · NEW 10 · ENTH 10 · SENIOR 5 | "under investigation" notice (Day 1*) · delisting statement or spin-cap ruling (week 2*) · brand response (week 2*) · refund and class-action chatter (weeks 3–4*) · resale-price drop (month 2*) · replacement choices (month 2*) | Market Pulse & Community Risk Watch · value & backlash, approval & rules, switching modules |
| 3 | Value challenger vs incumbent discounting | "Does a direct-to-consumer foam paddle with a strong warranty win share while incumbents discount, and where are the price cliffs?" | $99 · $129 · $159 · $179 | NEW 18 · REG 30 · IMP 20 · COMP 6 · ENTH 8 · SENIOR 6 · VALUE 10 · GIFT 2 | launch (Day 1) · reviewer "best value" roundup (week 3*) · incumbent promotions (month 2) · customer-service incident (month 2*) · counterfeit or warranty-verification question (month 3*) | Decision Memo, comparison mode · Gabor-Granger |

### 4.16 Export (EXP)
| ID | Requirement | Pri | Rationale | Acceptance criteria |
|---|---|---|---|---|
| FR-EXP-01 | Markdown export (`GET /api/reports/:id/export?format=md`): evidence grade and label in the header, sections in order, predictions and risk tables, every chart as a titled data table with its base, quotes with post ids, Methodology, audit summary and the mock marker when applicable. | MVP | Memos travel as documents and messages. | Given a report, when exported, then the file has the grade and label in its header, one table per chart and a post id for every quote. |
| FR-EXP-02 | Print stylesheet for print-to-PDF: light paper theme, navigation and actions hidden, figures never split across pages, citations printed as `[post 3f2a]`. | MVP | PDF without a server renderer. | Given a report, when I open the browser print preview, then navigation is hidden and no chart is split across pages. |
| FR-EXP-03 | CSV download of rendered tables: entity list, agent list, predictions and panel responses. | MVP | Analysts re-cut data in spreadsheets. | Given panel results, when I click **Export CSV**, then a CSV with one row per response downloads. |
| FR-EXP-04 | Server-rendered PDF export. | Later | Consistent files for leadership packs. | Given a report, when I choose PDF, then a paginated PDF matching the print layout downloads. |
| FR-EXP-05 | Bulk run export (posts, exposures, metric series, configuration) as JSON or CSV. | Later | Offline analysis and archiving. | Given a run group, when exported, then a bundle with all rows and a manifest downloads. |
| FR-EXP-06 | Webhook or Slack delivery of finished reports. | Later | Results arrive where the team works. | Given a configured webhook, when a report completes, then a message with title, verdict, grade and link is posted. |

---

## 5. Non-functional requirements
| ID | Area | Requirement | Target and verification |
|---|---|---|---|
| NFR-01 | Performance | Default run (80 agents × 16 rounds × 3 replicas) from **Start run** until all replicas finish | < 10 min on Vercel Pro with the live provider; measured by `scripts/smoke-live.ts` |
| NFR-02 | Performance | Step duration | ≤ 120 s planned work per step; `/api/inngest` `maxDuration = 300`; Inngest `checkpointing.maxRuntime` 150 s (300 − 120 − 30); p95 step < 120 s and none > 150 s in job events |
| NFR-03 | Performance | Live freshness and page speed | status visible ≤ 3 s after a server change; LCP < 2.5 s, INP < 200 ms, CLS < 0.1 on dashboard and report; a 2,000-node graph is interactive in < 2 s |
| NFR-04 | Performance | Build times (targets) | world build at N = 80 < 2 min live; extraction of a 300,000-character seed set < 5 min live; the numeric-only baseline adds no model calls and no extra steps |
| NFR-05 | Performance | Mock speed | mock call < 5 ms; integration pipeline (12 agents × 3 rounds × 2 replicas → report → panel) < 60 s in CI |
| NFR-06 | Cost | Default spend | default run < $1 of agent-model spend (≈ 450 agent calls per replica at ≈ 1.6k mostly cached input and 250 output tokens, at the list prices in the model price table); analysis and report add ≈ $0.3–0.8; persona prefixes are cache-eligible; the numeric-only baseline costs $0 |
| NFR-07 | Cost | Caps | `MAX_REPLICA_COST_USD` per replica (proposed default $2.00), `MAX_RUN_GROUP_COST_USD` per run group (proposed default $10.00), `MAX_CONCURRENT_RUNS` (proposed 3, counts replicas), `MAX_AGENTS` 300, `MAX_ROUNDS` 30, replicas ≤ 7, `AI_CONCURRENCY` 12; a breach ends in completed_partial, never in overspend |
| NFR-08 | Reliability | Checkpoint and resume | every step persists its results before completing; upserts keyed by (run, round, batch) make retries idempotent; 3 retries with backoff; resume restarts at the last completed round; at most one step of work is lost |
| NFR-09 | Reliability | Failure visibility | every failure yields an error job event (step, attempt, message) and a user-facing error state with a next action; no silently swallowed errors |
| NFR-10 | Reproducibility | Seeds and model ids | every generative artifact stores its seed and model id; mock mode is byte-identical for the same seed (ids and timestamps excluded); live mode repeats sampled attributes, graph and random draws for the same seed |
| NFR-11 | Security | Input handling | SSRF guard (FR-SEED-04); uploads ≤ 4 MB with MIME and magic-byte checks; raw bytes not stored; Zod validation on every route input; errors in the `{ ok, data, error }` envelope without stack traces |
| NFR-12 | Security | Secrets | secrets only in environment variables, Zod-validated at startup for the selected drivers (fail fast); `.env.example` documents every variable; no secrets in logs, job events, call records or client bundles |
| NFR-13 | Security | Access and transport | optional access gate (§4.13); `/api/inngest` signature-verified; same-origin API, no wildcard CORS; security headers: CSP, `X-Content-Type-Options: nosniff`, `Referrer-Policy: strict-origin-when-cross-origin`, `frame-ancestors 'none'`, HSTS on the production domain |
| NFR-14 | Security | Model-output safety | seed text delimited as untrusted; every model output schema-validated before use; the writer can cite only evidence-pack items; agents cannot cause effects outside the simulated platforms |
| NFR-15 | Privacy | Data location | seeds, worlds, runs, reports and interviews live only in the team's database (Supabase project or local PGlite); seed text leaves only to the configured model provider (Claude models via the AI SDK) for generation; no other processors |
| NFR-16 | Privacy | Logging | prompts and completions are not logged by default (`LOG_PROMPTS=false`); call records hold counts, cost and latency only; turning prompt logging on is an explicit, documented choice; deleting a scenario removes its derived data |
| NFR-17 | Privacy | Synthetic people | agents are synthetic; no photos or generated faces; real people appear only when named in seeds and are always shown as simulated personas |
| NFR-18 | Accessibility | WCAG 2.2 AA | keyboard operation for every flow (graph, feed and charts included); visible, unobscured focus; targets ≥ 24 px; AA contrast in both themes; a table twin for every chart; colour never the only signal; polite live announcements at most once per completed round; reduced motion honoured; axe checks in Playwright on every route in both themes |
| NFR-19 | Observability | Telemetry | `job_events` row for every step start, finish, retry and error; `llm_calls` row for every model call; `runs.progress` updated by every step; `/api/health` for database, jobs and provider; Inngest dashboard in production; UI log drawer; structured server logs without prompts |
| NFR-20 | Maintainability | Docs-first and gates | DESIGN.md is the source of truth and derived docs change in the same commit as behaviour; an ADR per significant decision; TypeScript strict; layering rules lint-enforced (DESIGN §2.3); files ≤ 800 lines; Zod schemas shared by DB, API and model I/O; `pnpm lint`, `typecheck`, `test`, `test:e2e` and `build` green; coverage ≥ 80% on `lib/**` |
| NFR-21 | Portability | Deploy and local targets | Vercel Pro (Node 22 or 24, Fluid compute) + Supabase Postgres (pooler :6543 with `prepare: false`; `DIRECT_URL` for migrations) + Inngest (Vercel integration); local zero-setup with PGlite, mock provider and inline driver on Windows, macOS and Linux, Node 22+; job driver and model provider swappable behind interfaces |
| NFR-22 | Capacity | Supported envelope | ≤ 300 agents, ≤ 30 rounds, ≤ 7 replicas per group, ≤ 2,000 entities per scenario, a handful of users; a default group uses ≈ 230 job steps (≈ 70 per replica plus the report), so if each step counts as one execution the free job plan (50k per month) covers ≈ 200 default groups a month |
| NFR-23 | Usability | Plain language and flow | a non-engineer completes J1–J4 without docs; no "LLM" or "tokens" outside Settings and cost detail; every long job shows progress and ETA; destructive actions confirm and state the consequence |
| NFR-24 | Compatibility | Browsers, sizes, themes | current and previous major versions of Chrome, Edge, Firefox and Safari; layouts verified at 390, 768 and 1280 px; light and dark themes |
| NFR-25 | Honesty | Simulated content is labelled | every report's first screen and export show the evidence grade and the synthetic label; verdicts respect the E4 ceiling; simulated time never shows real dates; mock output is marked; numbers come with bands and n (C10) |

---

## 6. Capability parity with the reference project
The reference project is the open-source simulator studied in R1 and R2 (clean-room rules: ADR-0014). "+" = PWS exceeds it; "gap" = PWS has less in the MVP.

| Capability | Reference project | PWS | Note |
|---|---|---|---|
| Seed formats | PDF, MD, TXT upload (50 MB, no OCR) | PDF, DOCX, TXT, MD ≤ 4 MB; URLs; pasted text | + DOCX, URLs, paste; smaller cap (platform body limit; Blob client uploads Later); OCR Later |
| Question input | free-text requirement | question + 7 templates with default events and report emphasis | + |
| Knowledge extraction | model-designed 10-type ontology; extraction outsourced to a hosted graph-memory service | in-house extraction into Postgres; 10 fixed types; quote and chunk provenance | + no external graph service; data stays in the team's database |
| Entity resolution | delegated; duplicate nodes a known issue | normalisation + trigram + model check | + |
| Temporal validity of facts | yes (from the graph service) | Later (FR-KG-08) | gap until v1.2 |
| Knowledge graph view | force graph | force graph + entity table twin, filters, search | parity, more accessible |
| Population size | equals the number of extracted entities, not settable | user-set N, 20–300 | + |
| Persona generation | model writes personas from graph context; stance and sentiment knobs never reach agents | attributes-first seeded sampler; model writes narrative only | + |
| Segments | none (entity types only) | 4–8 segments with baselines, the built-in library, or user-defined | + |
| Social graph | not seeded | seeded follow graph + communities | + |
| Platforms | two independent worlds (short-post, threaded) | Feed + Forum in one world with shared agent state | parity, different design |
| Simulated clock | starts at midnight; duration planned by the model | round schedules starting Day 1 09:00, incl. stretched custom schedules | + no dead night rounds |
| Feed | 2–5 posts, or 5 random posts of the top 100 | top-8 ranked feed + Forum hot score | + |
| Activation and actions | random time-weighted wake-ups; one decision per woken agent | activity tiers, forced activity, ≤ 3 actions per turn | + |
| Opinion dynamics | model-only, no controller | hybrid Friedkin–Johnsen with bounded confidence for every exposed agent | + |
| Scheduled interventions | generated but not consumed (opening posts only) | events at rounds, including world-variable changes | + |
| Live intervention | advertised; realised only through opening posts | Later (FR-EVT-07) | gap |
| Variants / A-B | none | variants as run groups + comparison report | + |
| Replicas | none (single run) | 3 by default, up to 7; median + 10–90% band | + |
| Baseline check | none | numeric-only baseline per run group in the audit panel | + |
| Reproducibility | no seeds; large run-to-run variance | seeded worlds and runs; mock byte-identical | + |
| Metrics from action logs | counters only | per-round metrics incl. E-I index, Gini, cascades | + |
| Live monitoring | polling, live action feed, counters, growing graph | polling, metric panels with bands, Feed/Forum, timeline, logs, cost | + (interaction graph Later) |
| Report content | 2–5 Markdown sections; no charts, tables, citation ids, confidence or verdict | template-driven memo: verdict with ceiling, evidence grade, predictions with bands, charts, risk register, compliance gate, recommendations, methodology | + |
| Evidence linking | soft, by text similarity | quotes validated against post ids, with click-through | + |
| Report process transparency | timeline of tool calls | audit panel (pack statistics, models, seeds, citations, baseline, time, cost) | parity, different form |
| Chat with the report | yes | Later (FR-RPT-20) | gap |
| Interview one agent | only while the simulation process is alive | any time after the run, silent (persisted state) | + |
| Survey many agents | one question to selected agents | panels: 6 answer types, 14-module bank, free-text-first mapping, results by segment | + |
| Price research methods | none | Van Westendorp PSM, Gabor-Granger | + |
| Checkpoint and resume | none | per-step checkpoints; resume from the last completed round | + |
| Token and cost accounting | none | every call recorded; live cost; estimates | + |
| Spend caps | none | per-replica and per-group caps + global limits | + |
| Access control | none; wildcard CORS; open security reports | optional access gate; same-origin API; SSRF guard; upload checks | + (accounts Later) |
| Deployment | single machine, dev-mode container, threads + subprocess | serverless (Vercel) + durable jobs; local zero-setup | + |
| Demo | static page with canned answers | mock mode runs the real pipeline; example library | + |
| Models | one chat model for every stage | Claude models via the AI SDK per role, switchable by environment; mock provider | + |
| UI languages | Chinese, English | English | gap (multi-language Later) |
| Export | Markdown download | Markdown, print-to-PDF, CSV tables | + |

---

## 7. Constraints
- C1 Platform: Vercel **Pro** (Hobby is non-commercial and capped at 300 s); 300 s default function invocation (800 s maximum on Pro); 4.5 MB request body, hence uploads ≤ 4 MB.
- C2 Jobs: Inngest; the free plan allows 5 concurrent steps account-wide and 50k executions a month, so steps inside one run are sequential and parallelism comes from replicas.
- C3 Database: Supabase Postgres through the transaction pooler (:6543, `prepare: false`); migrations through `DIRECT_URL`.
- C4 Stack pinned as in DESIGN §2.4 (ADR-0019); layering rules in DESIGN §2.3.
- C5 Clean room: no name, logo, code, assets, copy, UI or data from the reference project (ADR-0014).
- C6 Built by agent subagents from Markdown specs; the docs must make code-reading optional; DESIGN.md is the source of truth.
- C7 English UI, light and dark themes, original "editorial research lab" design (UI_DESIGN_SYSTEM.md, ADR-0013).
- C8 Models: Claude models via the AI SDK, one model per role (agent; analyst/writer), switchable by environment variable.
- C9 Local git with milestone commits; no push from the build session.
- C10 Intended use: simulations support relative comparison and early exploration; they are not for absolute market sizing or price optimization. All simulator output is evidence grade E4, and synthetic-only verdicts are capped at Conditional go.

## 8. Assumptions
- A1 Default run ≈ 80 agents × 16 rounds × 3 replicas, < 10 min wall-clock, < $1 of agent-model spend; analysis and report add ≈ $0.3–0.8.
- A2 Maximum supported run: 300 agents × 30 rounds × 7 replicas.
- A3 A handful of internal users and occasional runs (a few run groups a day), so the free job plan suffices (NFR-22).
- A4 Seed documents are confidential, stay in the team's database, and are ≤ 4 MB per file.
- A5 Provider rate limits do not bind at `AI_CONCURRENCY` 12–16 with one or two concurrent run groups (R4 estimate: concurrency 16 ≈ 320 requests per minute).
- A6 Users accept synthetic, directional evidence and validate high-stakes price decisions with human data.
- A7 Vercel functions may reach the model provider and user-supplied public URLs.

## 9. Out of scope
- Public multi-tenant SaaS, billing, self-serve sign-up.
- Posting to, or scraping, real social networks (only user-supplied URLs are fetched).
- Re-creating the reference project's UI, workflow or copy.
- Guaranteed or calibrated prediction accuracy, absolute market sizing, price optimization, revenue forecasts.
- Digital twins of real individuals built from personal data; impersonation (named actors are role-played and labelled simulated).
- Recruiting or fielding human panels (PWS recommends validation but does not run it; attaching results is Later, FR-RPT-21).
- Image or video understanding in seeds; agents browsing the web or using tools during a run.
- Mobile or desktop apps; non-English UI (Later); user accounts and push updates (Later).

## 10. Success metrics (MVP acceptance)
| # | Metric | Target | Verified by |
|---|---|---|---|
| S1 | Question to report in one sitting | 2 of 2 non-engineer testers complete J1–J4 unaided (proposed) | moderated session |
| S2 | Default run wall-clock | < 10 min on Vercel Pro | `scripts/smoke-live.ts` |
| S3 | Report completeness | verdict within the E4 ceiling (memo), evidence grade, predictions with bands, trajectory charts, segment analysis, ≥ 10 validated quotes, risk register, compliance gate, ranked recommendations, "what would change our mind", methodology with cost, audit panel | e2e test on a mock report + checklist |
| S4 | Baseline check | every run group has a numeric-only baseline shown in the audit panel | integration + e2e |
| S5 | Reproducibility | same seed in mock mode → byte-identical world, run and report content | integration test |
| S6 | Cost accounting | 100% of model calls recorded; run cost = sum of its calls | integration test |
| S7 | Zero-spend pipeline | full pipeline with `AI_PROVIDER=mock`; fresh clone runs without accounts | CI + manual check |
| S8 | Example library | all 3 examples run end-to-end in mock mode | e2e |
| S9 | Resume correctness | resumed mock run equals an uninterrupted run | integration test |
| S10 | Quality gates | lint, typecheck, test, test:e2e, build green; coverage ≥ 80% on `lib/**` | CI |
| S11 | Accessibility | no serious or critical axe violations on any route in either theme | Playwright + axe |
| S12 | Security | SSRF cases blocked, upload limits enforced, no secrets in logs or bundles | unit tests + security review |

## 11. Open questions
| # | Question | Proposed answer | Decide by |
|---|---|---|---|
| Q1 | How is human evidence attached once FR-RPT-21 exists (format, who assigns the grade)? | CSV import of panel or test results with a declared grade, approved by the insights analyst | owner, before v1.2 |
| Q2 | Defaults of `MAX_REPLICA_COST_USD`, `MAX_RUN_GROUP_COST_USD` and `MAX_CONCURRENT_RUNS` | $2.00 per replica; $10.00 per run group; 3 concurrent replicas | owner, before deploy |
| Q3 | Van Westendorp intersection convention | the common convention in `GLOSSARY.md`, stated on every chart | insights analyst, before T2.10 |
| Q4 | Seed text cap per scenario | 300,000 characters | owner |
| Q5 | A named stretched schedule preset for user scenarios (dense early rounds, weekly tail) | MVP: custom schedules and the examples' stretched schedules; v1.1: a named preset | owner |
| Q6 | Data retention | keep everything until the scenario is deleted | owner |
| Q7 | Real individuals named in seeds (athletes, reviewers) | role-play them as DESIGN allows, always labelled simulated; offer anonymisation later | owner |
| Q8 | Verdict rule beyond the E4 ceiling | writer proposes; a deterministic check also blocks verdicts the bands, the baseline or the compliance gate contradict (rule in `ENGINE.md`) | engine lead |
| Q9 | Should `/api/health` stay outside the access gate? | yes; it returns status only | engineer |
| Q10 | Which replica do panels use? | user-selected, default replica 1; pooling across replicas later | insights analyst |
| Q11 | Editable intent-to-purchase haircut (low/base/high) in the memo (R5) | Later, together with calibration | insights analyst |
| Q12 | Monthly spend budget beyond the per-replica and per-group caps | Later (FR-COST-09) | owner |

## 12. Sources and consistency notes
- `docs/design/DESIGN.md` v0.3 (§0 decisions D1–D4, §1 product, §3 orchestration, §4 engine, §5 reports and interviews, §9 security, §14 decision log → `DECISIONS/`).
- `reports/Parallel world simulator build research.md` (evidence grades and the Conditional-go ceiling, memo structure with compliance gate, 14-module question bank, numeric-only baseline, stretched schedules for month-scale scenarios).
- `docs/UI_DESIGN_SYSTEM.md` (copy rules, confidence and likelihood scales, page specs).
- Research notes in `research_notes/` (digest in `findings.md`): R1 and R2 reference-project studies; R3 `platform_and_stack_2026.md`; R4 `llm_social_simulation_methods.md`; R5 `market_research_methods_and_paddle_market.md`.
- Consistency notes for derived documents (DESIGN wins):
  - UI_DESIGN_SYSTEM §6.2 follows DESIGN: N = 80 by default, run presets and per-run round schedules (`launch-week` ≈ 8 days); its alignment addendum (§11) is the detailed spec.
  - UI_DESIGN_SYSTEM §8.2 equates one round with one day; DESIGN §4.5 rounds last 6–24 simulated hours. UI copy should show simulated day and time.
  - UI_DESIGN_SYSTEM §6.4–6.5 predate replicas, the verdict, the evidence grade, the compliance gate, the scenario-comparison section and the audit panel; FR-REP-05, FR-RPT-04 to FR-RPT-06, FR-RPT-11 and FR-RPT-15 add them.
  - DESIGN §5.1 lists twelve memo sections; FR-RPT-04 adds the risk register name, the compliance gate and the confidence statement from the research report, and DESIGN's verdict list is constrained by the E4 ceiling (FR-RPT-05).
  - DESIGN §8, the authoritative skeleton (§2.5), this PRD and UI_DESIGN_SYSTEM all use `/runs/[groupId]/interview` (run-group id, with a replica selector).
