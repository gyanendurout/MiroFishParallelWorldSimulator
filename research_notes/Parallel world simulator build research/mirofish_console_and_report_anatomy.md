# MiroFish demo console and finished-report anatomy (information architecture, content, data shapes)

Scope: the public MiroFish demo (https://666ghj.github.io/mirofish-demo/) and its deep-linked finished report (`/console/report/report_888bc26a43a1`), cross-checked against the upstream MiroFish repo (https://github.com/666ghj/MiroFish).

Method (the demo is a JS-rendered SPA, so plain fetching returns nothing useful): (1) downloaded the built Vite chunks and parsed the embedded datasets and mock-API logic as text, without executing any site code; (2) read the upstream Vue/Python source for the same components; (3) viewed the six README screenshots; (4) rendered the deep link once in a headless browser to confirm the bundle-based reading. Field names, enum values and tool names are quoted as API-contract identifiers; UI wording is paraphrased, not copied. Counts marked "computed" were produced by my own parsing of the embedded JSON.

Quick orientation for the reader: the console is a 5-step pipeline (graph build -> environment setup -> dual-platform simulation -> report generation -> deep interaction). The "finished report" is a narrative document (title, one-sentence summary, 2-5 sections) shown next to an audit-trail timeline of the ReportAgent's tool calls. The only data visualization in the product is a D3 force-directed knowledge graph; there are no charts, tables, confidence scores or citation IDs in the report.

## Key Question 1: Where does the demo's content live, and how was the JS-rendered deep link accessed?

### Takeaway
The demo is a Vue 3 / Vite single-page app whose HTML is an empty shell; there are no JSON files on the site and no public demo repo. Every dataset (report, agent logs, graphs, personas, simulation config, 732 recorded actions) is embedded as JSON literals inside lazily loaded JS chunks and served by a mock API layer (chat and interview answers are canned, not LLM-generated). I extracted the datasets by parsing the chunks as text and confirmed the page structure with one real rendering of the deep link.

### Cited Findings
- The site root and the deep link return the identical 1,359-byte HTML shell (`<div id="app">`, one module script `/mirofish-demo/assets/index-BnqFA15a.js`, one CSS file, Google Fonts links, a Cloudflare analytics beacon); the deep link is served with HTTP status 404 (GitHub Pages SPA fallback), and WebFetch also received a 404, so no rendered content is reachable by plain fetching — [site root](https://666ghj.github.io/mirofish-demo/), [deep link](https://666ghj.github.io/mirofish-demo/console/report/report_888bc26a43a1)
- The shell's `Last-Modified` header is Fri, 03 Apr 2026 (a build from April 2026); the upstream repo was pushed as recently as 2026-10-16, so the demo may lag the upstream UI — [site root](https://666ghj.github.io/mirofish-demo/), [GitHub API: user repos](https://api.github.com/users/666ghj/repos)
- Probing guessed data paths (`/data/`, `/api/`, `/demo-data/`, report-named JSON files) returned the same 404 shell. The only real static assets besides the bundle are a crowd-animation avatar manifest (`/peeps/manifest.json`, indices 1-105), logos, and a downloadable seed PDF (`/demo/武汉大学品牌声誉深度分析报告.pdf`, 2,893,754 bytes) — [peeps manifest](https://666ghj.github.io/mirofish-demo/peeps/manifest.json), [seed PDF](https://666ghj.github.io/mirofish-demo/demo/%E6%AD%A6%E6%B1%89%E5%A4%A7%E5%AD%A6%E5%93%81%E7%89%8C%E5%A3%B0%E8%AA%89%E6%B7%B1%E5%BA%A6%E5%88%86%E6%9E%90%E6%8A%A5%E5%91%8A.pdf)
- No separate public demo repo exists: the GitHub API returned 404 for `666ghj/mirofish-demo`, `mirofish-live-demo`, `MiroFish-demo`, `MiroFish-Demo`; the user's public repos are MiroFish, BettaFish, MindSpider and others. The README links its "live demo" to the GitHub Pages URL above — [GitHub API: user repos](https://api.github.com/users/666ghj/repos), [README](https://github.com/666ghj/MiroFish)
- The main bundle defines a history-mode router with base `/mirofish-demo/` and these routes: `/` and `/marketing` (marketing landing page), `/console` (launch screen), and under `/console`: `process/:projectId`, `simulation/:simulationId`, `simulation/:simulationId/start`, `report/:reportId`, `interaction/:reportId`; the view components are lazy-loaded chunks (ConsoleHome, ConsoleLayout, MainView, SimulationView, SimulationRunView, ReportView, InteractionView) — [main bundle](https://666ghj.github.io/mirofish-demo/assets/index-BnqFA15a.js)
- Data chunks and sizes: `report-DPWYBJM4.js` (911,810 B) holds the report JSON (English and Chinese variants) plus agent-log and console-log arrays; `simulation-9tkhYgYX.js` (2,680,130 B) holds project/ontology, 55 persona profiles, simulation config, run status and a 732-action log (two language variants) plus the mock run engine; `graph-GP6axOg6.js` (3,083,782 B) holds four graph snapshots (base and post-simulation, two languages) plus mock graph-build APIs — [report chunk](https://666ghj.github.io/mirofish-demo/assets/report-DPWYBJM4.js), [simulation chunk](https://666ghj.github.io/mirofish-demo/assets/simulation-9tkhYgYX.js), [graph chunk](https://666ghj.github.io/mirofish-demo/assets/graph-GP6axOg6.js)
- The datasets are stored as ``JSON.parse(`...`)`` template literals and plain object literals; I decoded them by text parsing (no execution), and the parsed report matched the rendered page (3 sections, 10 tool calls, 6m 54s) — [report chunk](https://666ghj.github.io/mirofish-demo/assets/report-DPWYBJM4.js), [ReportView chunk](https://666ghj.github.io/mirofish-demo/assets/ReportView-9TOhu1ap.js)
- Mock API behavior: responses use a `{code:0, success:true, data, msg}` envelope with artificial delays of roughly 100-1500 ms. "Generate report" flips a replay mode in which the agent log is revealed 5 events per poll (pausing about 2 s after the planning events) and the console log proportionally; when the deep link is opened directly (no replay mode) the entire 48-event log is returned at once, so the page appears already finished — [report chunk](https://666ghj.github.io/mirofish-demo/assets/report-DPWYBJM4.js)
- The "chat with Report Agent" mock returns one templated answer (it echoes the first ~30 characters of the question and then a fixed paragraph about the case) with `chat_id: "chat_mock_001"`; the "interview agents" mock returns one of five templated first-person paragraphs per agent per language. The launch screen itself states the page is a static demo and that deep agent interaction is not connected to an LLM — [report chunk](https://666ghj.github.io/mirofish-demo/assets/report-DPWYBJM4.js), [simulation chunk](https://666ghj.github.io/mirofish-demo/assets/simulation-9tkhYgYX.js), [main bundle (i18n)](https://666ghj.github.io/mirofish-demo/assets/index-BnqFA15a.js)
- Default UI language is English: the locale is `localStorage["mirofish_locale"]` or `en-US`, and `zh-CN` messages ship too; every dataset exists in both languages, so the deep link opens in English unless the user switches — [main bundle](https://666ghj.github.io/mirofish-demo/assets/index-BnqFA15a.js)
- The demo is a build of the same frontend as the upstream repo (same Step1-Step5 components, GraphPanel, history database) with a mock API in place of the Flask backend; upstream frontend dependencies are Vue 3.5, vue-router 4.6, vue-i18n 11, axios and D3 7.9 — [frontend/package.json](https://raw.githubusercontent.com/666ghj/MiroFish/main/frontend/package.json), [router](https://raw.githubusercontent.com/666ghj/MiroFish/main/frontend/src/router/index.js)
- Headless-browser rendering of the deep link (1700x1100 viewport) showed: a header with back button, logo, a three-way view switch (Graph / Split / Workbench, Workbench active), "Step 4/5 Report" with a Completed status, a language toggle and a GitHub link; a left panel with a "Prediction Report" tag, report ID, serif title, italic summary and a collapsible numbered section; a right panel with Sections 3/3, Elapsed 6m 54s, Tools 10, a Completed badge, a workflow step list (Planning / three sections / Complete), a primary button to the interaction step, and timeline cards; and a black console-output strip along the bottom — [deep link, rendered by me in headless Edge](https://666ghj.github.io/mirofish-demo/console/report/report_888bc26a43a1)

### Inferences
- The demo is a composite of separately recorded runs, not one coherent run: IDs and counts do not reconcile (report: simulation `sim_f4b3099d1b42`, graph `mirofish_16c812d903f14f0c`, "5 of 130 agents" interviewed; persona/config data: `sim_3b1c86fb56b0`, 55 agents; run log: `sim_3600015d7ca4`, 732 actions across 181 distinct platform/agent pairs; graph snapshots: `mirofish_d78856c486794995`; project record: `mirofish_64d5d5b9c6f94ec8`). A design team should not treat cross-screen numbers in the demo as consistent. (Derived from the parsed datasets in the chunks cited above.)
- Because the mock `getReport` handler ignores its argument (minified `R=s=>t(m(),300)`), any report ID opened in the demo would likely render the same report; `report_888bc26a43a1` is just the ID embedded in the data (inference from minified code in the [report chunk](https://666ghj.github.io/mirofish-demo/assets/report-DPWYBJM4.js)).
- The cursor-based incremental log API (`from_line`, `has_more`) is what makes the report page replayable in a static demo; an original design with a recorded or file-backed report can reuse the same idea (a recorded event stream replayed on a timer).

### Gaps
- I could not render the interaction, simulation-run and environment-setup routes: after the first successful headless screenshot, further headless captures failed in this environment. Those screens are described from the compiled chunks, the upstream Vue source and the README screenshots instead.
- The private/hidden source repo for the demo build (the `mirofish-demo` base path implies one) was not found, so the demo's mock layer could only be read from minified chunks.
- DeepWiki pages for MiroFish could not be fetched (HTTP 429), so no DeepWiki content is used as evidence.

## Key Question 2: What is the end-to-end console workflow (screens and steps)?

### Takeaway
One persistent shell hosts a five-step pipeline: the left pane is a live knowledge-graph view, the right pane is the current step's workbench, and a header shows "Step n/5", status and a Graph / Split / Workbench view switch. Flow: entry (seed document + natural-language prediction question) -> 1 Graph Build -> 2 Environment Setup -> 3 Simulation -> 4 Report -> 5 Deep Interaction. A history database lists past projects, but only steps 1, 2 and 4 can be replayed from it.

### Cited Findings
#### Stages as the product defines them
- The five stages (paraphrased): (1) graph building: extract reality seeds, inject individual and collective memory, build a GraphRAG; (2) environment setup: extract entity relationships, generate personas, inject per-agent configuration; (3) simulation: parallel dual-platform run, automatic parsing of the prediction requirement, dynamic temporal-memory updates; (4) report generation: a ReportAgent with a toolset analyzes the post-simulation environment; (5) deep interaction: chat with any simulated individual or with the ReportAgent — [README](https://github.com/666ghj/MiroFish), [main bundle i18n](https://666ghj.github.io/mirofish-demo/assets/index-BnqFA15a.js)
- Routes map 1:1 to steps (real app: `/process/:projectId`, `/simulation/:simulationId`, `/simulation/:simulationId/start`, `/report/:reportId`, `/interaction/:reportId`; the demo prefixes `/console`) — [router](https://raw.githubusercontent.com/666ghj/MiroFish/main/frontend/src/router/index.js), [main bundle](https://666ghj.github.io/mirofish-demo/assets/index-BnqFA15a.js)

#### Entry screen
- Real app: upload area (accepts `.pdf,.md,.txt`), a free-text prediction-requirement field, a launch button, a "system ready" status block with the five-step workflow list, and below it a history database of earlier projects. Backend allows pdf/md/txt/markdown with a 50 MB request limit and chunks text at 500 characters with 50 overlap — [Home.vue](https://raw.githubusercontent.com/666ghj/MiroFish/main/frontend/src/views/Home.vue), [config.py](https://raw.githubusercontent.com/666ghj/MiroFish/main/backend/app/config.py), [README screenshot 1](https://raw.githubusercontent.com/666ghj/MiroFish/main/static/image/Screenshot/%E8%BF%90%E8%A1%8C%E6%88%AA%E5%9B%BE1.png)
- Demo `/console`: read-only. It shows the seed as a downloadable demo PDF, a prefilled prediction question about a university's revocation of a disciplinary decision, an engine badge, a "Try Now" button that routes to `process/new`, and a notice that it is a static demo — [ConsoleHome chunk](https://666ghj.github.io/mirofish-demo/assets/ConsoleHome-oytyOOv4.js)
- The marketing landing page (`/`) is separate from the console: hero, five-step workflow, six use-case cards (financial decisions, policy opinion forecasting, crisis PR, marketing tests, fiction deduction, academic research), demo videos and a waitlist — [main bundle i18n](https://666ghj.github.io/mirofish-demo/assets/index-BnqFA15a.js)

#### Shell common to steps 1-5
- Header: back button, logo, view switcher (Graph | Split | Workbench), "Step n/5" plus step name, a status indicator, language toggle, GitHub link; left graph panel; right step component; a log strip along the bottom (labelled system dashboard in steps 1-3, console output in step 4) — [MainView.vue](https://raw.githubusercontent.com/666ghj/MiroFish/main/frontend/src/views/MainView.vue), [Step4Report.vue](https://raw.githubusercontent.com/666ghj/MiroFish/main/frontend/src/components/Step4Report.vue), [deep link render](https://666ghj.github.io/mirofish-demo/console/report/report_888bc26a43a1)
- Default view mode is `split` for process, simulation and simulation-run, and `workbench` for report and interaction. In the demo's shared layout the graph load is deferred while in workbench mode and graph data is cached between routes — [ReportView.vue](https://raw.githubusercontent.com/666ghj/MiroFish/main/frontend/src/views/ReportView.vue), [MainView.vue](https://raw.githubusercontent.com/666ghj/MiroFish/main/frontend/src/views/MainView.vue), [ConsoleLayout chunk](https://666ghj.github.io/mirofish-demo/assets/ConsoleLayout-B7Ulk4ZY.js)

#### Step 1 - Graph Build
- Card 01 "ontology generation": an LLM reads the documents and the requirement and produces entity types and relation types, shown as tags; clicking a tag opens a detail overlay (attributes and examples for entities; source/target type pairs for relations). Card 02 "GraphRAG build": the text is chunked and a knowledge graph is built in Zep, with stat cards for entity nodes, relation edges and schema types. Card 03 "complete": a button creates a simulation (`project_id`, `graph_id`, `enable_twitter`, `enable_reddit`) and moves to step 2 — [Step1GraphBuild.vue](https://raw.githubusercontent.com/666ghj/MiroFish/main/frontend/src/components/Step1GraphBuild.vue), [MainView chunk](https://666ghj.github.io/mirofish-demo/assets/MainView-CUsbwkgO.js)
- Current upstream ontology rules: exactly 10 entity types (8 specific types plus two fallback types, Person and Organization), 6-10 relation (edge) types, 1-3 attributes per entity type; the demo's recorded project shows 9 entity types and 6 edge types (University, Student, Professor, Alumni, MediaOutlet, GovernmentAgency, NGO, Person, Organization), with chunk_size 500 / overlap 50 and 20,862 characters of extracted text — [ontology_generator.py](https://raw.githubusercontent.com/666ghj/MiroFish/main/backend/app/services/ontology_generator.py), [graph chunk](https://666ghj.github.io/mirofish-demo/assets/graph-GP6axOg6.js)

#### Step 2 - Environment Setup (five cards)
- 01 simulation instance created; 02 generate agent personas (live counter, persona cards showing username, handle, profession, short bio and up to three interest tags; a card opens a modal with age, gender, country, MBTI, bio, topics, a long persona narrative and a four-part persona overview: event experience, behavior profile, unique memory, social network); 03 dual-platform simulation config (time config, per-agent config, per-platform recommendation settings, and the LLM's stated reasoning); 04 initial activation orchestration (narrative direction, initial hot topics, initial post sequence); 05 ready (rounds config auto vs custom with a time estimate, a start button, back to graph) — [Step2EnvSetup.vue](https://raw.githubusercontent.com/666ghj/MiroFish/main/frontend/src/components/Step2EnvSetup.vue), [main bundle i18n](https://666ghj.github.io/mirofish-demo/assets/index-BnqFA15a.js), [README screenshot 2](https://raw.githubusercontent.com/666ghj/MiroFish/main/static/image/Screenshot/%E8%BF%90%E8%A1%8C%E6%88%AA%E5%9B%BE2.png), [README screenshot 3](https://raw.githubusercontent.com/666ghj/MiroFish/main/static/image/Screenshot/%E8%BF%90%E8%A1%8C%E6%88%AA%E5%9B%BE3.png)
- Config panel contents: time config (total simulated hours, minutes per round, total rounds, active agents per hour range, and activity multipliers for peak, work, morning and off-peak hours); per-agent table (activity level bar, posts per hour, comments per hour, response-delay range, sentiment bias, stance badge of neutral/supportive/opposing/observer, influence weight, a 24-hour active-hours strip); platform settings (recency, popularity and relevance weights, viral threshold, echo-chamber strength); the screenshot shows an example run of 120 simulated hours, 60-minute rounds, 120 rounds, 8-30 active agents per hour — [Step2EnvSetup.vue](https://raw.githubusercontent.com/666ghj/MiroFish/main/frontend/src/components/Step2EnvSetup.vue), [README screenshot 2](https://raw.githubusercontent.com/666ghj/MiroFish/main/static/image/Screenshot/%E8%BF%90%E8%A1%8C%E6%88%AA%E5%9B%BE2.png)
- Initial activation (screenshot): a narrative-direction paragraph, a chip list of initial hot topics, and a numbered "initial activation sequence" of seed posts, each labelled with the poster's entity type and agent handle — [README screenshot 3](https://raw.githubusercontent.com/666ghj/MiroFish/main/static/image/Screenshot/%E8%BF%90%E8%A1%8C%E6%88%AA%E5%9B%BE3.png)

#### History
- Project cards show simulation ID, availability icons for graph build / environment setup / report, the first few files, a title taken from the first 20 characters of the requirement, and the full requirement; clicking opens a replay modal with the requirement, files and buttons to Step 1, Step 2 and Step 4. The locale text states that Step 3 (run) and Step 5 (interaction) must be started at runtime and cannot be replayed from history — [HistoryDatabase.vue](https://raw.githubusercontent.com/666ghj/MiroFish/main/frontend/src/components/HistoryDatabase.vue), [locales/en.json](https://raw.githubusercontent.com/666ghj/MiroFish/main/locales/en.json)
- The landing screenshot's marketing claims are an average cost of about 5 USD per simulation and "up to million-scale agents" (read from the screenshot; unverified marketing claims) — [README screenshot 1](https://raw.githubusercontent.com/666ghj/MiroFish/main/static/image/Screenshot/%E8%BF%90%E8%A1%8C%E6%88%AA%E5%9B%BE1.png)

### Inferences
- Why it is useful: a persistent world-model pane (the graph) stays visible as context in every step while the right pane changes task; the "Step n/5" label gives orientation in a long-running pipeline; workbench mode gives the report full reading width, and graph mode gives the graph full width.
- Each step is gated by creating a new backend object (project -> graph -> simulation -> report), so the user-visible lineage is a chain of IDs. An original design would benefit from showing that lineage explicitly (seed -> graph -> persona set -> run -> report).
- History replay is deliberately limited to artifacts that are stored (graph, setup, report); run and interaction are live-process features. A design that stores the full run log (as this demo's 732-action dataset does) can offer replay for those steps too.

### Gaps
- The demo's own pipeline screens (the mocked `process/new` graph build and the environment-setup pages) were read from code only; I could not observe them rendered.
- README screenshots come from other datasets (a chip/GPU-company case, the Wuhan case, a land-parcel graph), not from the demo dataset, so numbers in them (39 agents, 68 agents, 120 hours) are illustrative only.

## Key Question 3: What does the console show while things are running (build, setup, simulation, report generation)?

### Takeaway
Every stage streams progress: a task-progress bar and incremental graph for step 1, staged progress with a live persona counter for step 2, a dual-platform live action feed with round/time/action counters and a graph that keeps growing for step 3, and a step-by-step agent timeline plus console log for step 4. Updates are HTTP polling (about 1.5-3 s; 30 s for the graph), not WebSockets, and there are no time-series charts anywhere in the console.

### Cited Findings
#### Step 1 and Step 2 progress
- Step 1 shows an ontology-generation progress message, then a graph-build progress value, and the graph pane displays a "updating in real time" hint while building; in the demo the mock reveals graph nodes in proportion to the simulated build progress — [Step1GraphBuild.vue](https://raw.githubusercontent.com/666ghj/MiroFish/main/frontend/src/components/Step1GraphBuild.vue), [GraphPanel.vue](https://raw.githubusercontent.com/666ghj/MiroFish/main/frontend/src/components/GraphPanel.vue), [graph chunk](https://666ghj.github.io/mirofish-demo/assets/graph-GP6axOg6.js)
- Step 2's prepare task reports staged progress: stage 1 generate agent profiles (item counter x of 55 in the demo mock), stage 2 generate simulation config, stage 3 prepare the simulation script / initial activation orchestration, stage 4 final check; the response carries `progress_detail` with `current_stage`, `stage_index`, `total_stages`, `current_item`, `total_items`, `item_description`. The dashboard log narrates entities extracted from the graph, per-profile progress (name and profession), and a config summary (agent count, duration, initial posts, hot topics, platform config, rounds, narrative direction) — [simulation chunk](https://666ghj.github.io/mirofish-demo/assets/simulation-9tkhYgYX.js), [main bundle i18n](https://666ghj.github.io/mirofish-demo/assets/index-BnqFA15a.js)

#### Step 3 - simulation monitor
- Top control bar: two platform status cards (a feed-style "plaza" platform modelled on a Twitter-like network and a topic/community platform modelled on a Reddit-like network), each with round counter current/total, simulated elapsed time, action count, an active/completed state, and a hover list of the actions available on that platform; plus a button to generate the report once the run completes — [Step3Simulation.vue](https://raw.githubusercontent.com/666ghj/MiroFish/main/frontend/src/components/Step3Simulation.vue)
- Main area: one merged chronological "dual timeline" feed. A header shows total events with a per-platform breakdown. Each card has a platform marker, agent name, an action badge (POST, QUOTE, REPOST, LIKE, COMMENT, SEARCH, FOLLOW, IDLE), round/time, and a body specific to the action type: post text; quote post with the quoted original; repost with source; like with the liked post text and author; comment text; search query; follow target; idle; plus a generic fallback. A bottom log prints per-round lines with platform, round/total, simulated hours and action count — [Step3Simulation.vue](https://raw.githubusercontent.com/666ghj/MiroFish/main/frontend/src/components/Step3Simulation.vue)
- Platform action vocabularies (from the OASIS engine): Twitter-like platform: CREATE_POST, LIKE_POST, REPOST, FOLLOW, DO_NOTHING, QUOTE_POST; Reddit-like platform: LIKE_POST, DISLIKE_POST, CREATE_POST, CREATE_COMMENT, LIKE_COMMENT, DISLIKE_COMMENT, SEARCH_POSTS, SEARCH_USER, TREND, REFRESH, DO_NOTHING, FOLLOW, MUTE — [run_parallel_simulation.py](https://raw.githubusercontent.com/666ghj/MiroFish/main/backend/scripts/run_parallel_simulation.py)
- Update mechanism: run-status polled every 2 s, run-status detail (recent actions) every 3 s, graph refreshed every 30 s while simulating; the agent log and console log in step 4 are polled every 2 s and 1.5 s. This is HTTP polling; one third-party write-up says "WebSocket updates", which the source does not support — [Step3Simulation.vue](https://raw.githubusercontent.com/666ghj/MiroFish/main/frontend/src/components/Step3Simulation.vue), [SimulationRunView.vue](https://raw.githubusercontent.com/666ghj/MiroFish/main/frontend/src/views/SimulationRunView.vue), [ReportView chunk](https://666ghj.github.io/mirofish-demo/assets/ReportView-9TOhu1ap.js); contradicted by [apidog write-up](https://apidog.com/blog/what-is-mirofish/)
- Graph pane during the run: a hint that graph memory is updating in real time (agent actions are written back into the temporal knowledge graph); after the run ends a dismissible hint says some content may still be pending. In the demo data the graph grows from a 132-node / 222-edge base to a 341-node / 1,766-edge post-simulation graph (209 new nodes), and 757 of the 1,766 edges carry an `invalid_at` timestamp (superseded or historical facts) (computed) — [GraphPanel.vue](https://raw.githubusercontent.com/666ghj/MiroFish/main/frontend/src/components/GraphPanel.vue), [graph chunk](https://666ghj.github.io/mirofish-demo/assets/graph-GP6axOg6.js)
- Demo mock run: start sets total rounds to 40 (the recording) unless overridden; each status poll advances both platforms by 3 rounds with proportionally scaled counters; the detail endpoint returns recorded actions with `round_num` <= the current round — [simulation chunk](https://666ghj.github.io/mirofish-demo/assets/simulation-9tkhYgYX.js)
- Recorded run in the demo (computed): 732 actions (276 on the Twitter-like platform, 456 on the Reddit-like one) in rounds 0-40; by type CREATE_POST 133, QUOTE_POST 90, LIKE_POST 174, REPOST 25, CREATE_COMMENT 207, LIKE_COMMENT 27, DISLIKE_POST 26, FOLLOW 28, SEARCH_POSTS 3, DO_NOTHING 18, DISLIKE_COMMENT 1; per-round volume peaks at round 9 (102 actions); wall-clock 2026-02-11 06:57 to 09:19 — [simulation chunk](https://666ghj.github.io/mirofish-demo/assets/simulation-9tkhYgYX.js)
- Recorded configuration in the demo (computed): 72 simulated hours at 60 minutes per round, 10-27 agents activated per hour, peak hours (4 hours) x1.5, work hours (10 hours) x0.7, morning (3 hours) x0.4, off-peak (6 hours) x0.05; 55 agents (Person 15, University 11, Organization 10, MediaOutlet 6, Student 6, Alumni 3, Professor 3, GovernmentAgency 1) with stance neutral 24 / opposing 19 / supportive 12, influence weight 1.0-2.9, sentiment bias -0.7 to 0.6; 4 initial posts, 5 hot topics, a narrative-direction paragraph; recommendation weights and viral threshold differ per platform (10 vs 15) and echo-chamber strength (0.5 vs 0.6) — [simulation chunk](https://666ghj.github.io/mirofish-demo/assets/simulation-9tkhYgYX.js)

#### Step 4 - while the report is generated
- The report page is built for live generation: the left report fills in section by section (spinner on the active section), the right panel shows a step list, metrics (sections done/total, elapsed, tool-call count, status pill) and a growing event timeline, and the bottom strip streams console lines (INFO/WARNING/ERROR coloring). Details are in Key Question 4 — [Step4Report.vue](https://raw.githubusercontent.com/666ghj/MiroFish/main/frontend/src/components/Step4Report.vue)

### Inferences
- The console's "metrics" are counters and a feed, never charts: no volume-over-time, sentiment-over-time or per-segment curves are drawn even though the data (732 timestamped actions with round numbers) could support them. An original design offering equivalent capability could add them, but they would be additions, not parity.
- Why the live feed is useful: it lets the user watch emergent behavior and sanity-check agents' voices before trusting the report; the growing graph visualizes the "memory" that the ReportAgent will later query.
- Polling with incremental cursors (`from_line`) is simple and replayable; it makes a static or recorded demo possible without a live backend.

### Gaps
- I did not observe the step-3 monitor rendered; the description comes from the Vue source and compiled chunk. The demo's mock only fast-forwards recorded rounds.
- Step 1 and step 2 progress screens in the demo run through mock tasks that I did not execute.

## Key Question 4: What is the anatomy of the finished report page (layout, sections, order, question types answered)?

### Takeaway
The report page is a two-column workbench: the left column is the deliverable (title, one-sentence summary, 2-5 collapsible numbered narrative sections of markdown with bold sub-headings, blockquoted evidence and numbered forecast conclusions); the right column is an audit trail (metrics, step list, event timeline of planning, tool calls, tool results and section generation). The demo report has three sections about opinion trajectory, differentiated behavior of agent groups, and governance/reputation-risk implications, and contains no charts, tables, citations or confidence scores.

### Cited Findings
#### Page frame and left column
- Header and view switch as in Key Question 2; the report page defaults to workbench view, with the graph reachable through the Graph and Split modes — [ReportView.vue](https://raw.githubusercontent.com/666ghj/MiroFish/main/frontend/src/views/ReportView.vue), [deep link render](https://666ghj.github.io/mirofish-demo/console/report/report_888bc26a43a1)
- Left column structure: a header block (a "prediction report" tag, the report ID, an H1 title, a one-sentence italic sub-title that is the outline summary, a divider), then the sections list. Each section row has a two-digit number, title, and a collapse chevron that appears once the section is complete; row states are pending, active and completed; the body is the rendered markdown, or a spinner with a "generating <title>" message while active; before the outline exists the column shows a waiting placeholder — [Step4Report.vue](https://raw.githubusercontent.com/666ghj/MiroFish/main/frontend/src/components/Step4Report.vue)
- The in-page markdown renderer is a small custom regex converter: headings (levels mapped down), blockquotes, nested ordered/unordered lists, bold/italic, inline code, code blocks, horizontal rule; it strips a leading `## title` from a section (the row already shows the title) and repairs numbering for ordered lists split by paragraphs — [Step4Report.vue](https://raw.githubusercontent.com/666ghj/MiroFish/main/frontend/src/components/Step4Report.vue), [markdown chunk](https://666ghj.github.io/mirofish-demo/assets/markdown-Cxda3kyx.js)
- Writer rules that shape section content: the outline has a title, a one-sentence summary and 2-5 sections (no subsections); each section is written by a ReACT loop that must call tools (at least 3, at most 5 per section), must quote agents' original statements as evidence, must not invent usernames, quotes or statistics, must say so if information is missing, must not use markdown headings inside a section (bold lines act as sub-headings), must put each quote in its own paragraph, and must read previously written sections to avoid repetition — [report_agent.py](https://raw.githubusercontent.com/666ghj/MiroFish/main/backend/app/services/report_agent.py)
- The report's declared purpose is to answer three things from a "god's-eye view" of the simulated future: what happened under the injected condition, how each kind of agent reacted and acted, and which trends and risks the simulation reveals; it is explicitly not an analysis of present reality — [report_agent.py](https://raw.githubusercontent.com/666ghj/MiroFish/main/backend/app/services/report_agent.py)

#### Right column (workflow / audit trail)
- Top metrics row: sections completed/total, elapsed time, number of tool calls, and a status pill (waiting / generating / completed). Below, a step list: "Planning / Outline" (label PL), numbered sections, and "Complete" (label OK), each with a done/active/todo dot and an "in progress" or "finalizing" tag; when complete, a primary button leads to deep interaction. The demo build also has a sticky compact step indicator with a dropdown of steps — [Step4Report.vue](https://raw.githubusercontent.com/666ghj/MiroFish/main/frontend/src/components/Step4Report.vue), [ReportView chunk](https://666ghj.github.io/mirofish-demo/assets/ReportView-9TOhu1ap.js), [README screenshot 4](https://raw.githubusercontent.com/666ghj/MiroFish/main/static/image/Screenshot/%E8%BF%90%E8%A1%8C%E6%88%AA%E5%9B%BE4.png)
- Event timeline card types (10): report started (shows simulation ID and the requirement), planning, plan complete (badge "N sections planned"), section start (number and title), tool call (tool badge; "show params" toggle), tool result (structured vs raw toggle), LLM response (iteration, "tools: yes/no", "final: yes/no", show-response toggle), content ready, section done, complete banner; every card carries an "+elapsed seconds" badge, and the latest card is highlighted — [Step4Report.vue](https://raw.githubusercontent.com/666ghj/MiroFish/main/frontend/src/components/Step4Report.vue)
- Tool metadata known to the UI: insight_forge ("Deep Insight", purple, lightbulb), panorama_search ("Panorama Search", blue, globe), interview_agents ("Agent Interview", green, users), quick_search ("Quick Search", orange, zap), plus two lesser tools get_graph_statistics ("Graph Stats") and get_entities_by_type ("Entity Query"); the demo's report used only the first four — [ReportView chunk](https://666ghj.github.io/mirofish-demo/assets/ReportView-9TOhu1ap.js), [report_agent.py](https://raw.githubusercontent.com/666ghj/MiroFish/main/backend/app/services/report_agent.py)
- Bottom console strip: raw INFO lines from the tool services (238 lines in the demo), colored for warnings and errors — [Step4Report.vue](https://raw.githubusercontent.com/666ghj/MiroFish/main/frontend/src/components/Step4Report.vue), [report chunk](https://666ghj.github.io/mirofish-demo/assets/report-DPWYBJM4.js)

#### Demo report content (English dataset; report_id `report_888bc26a43a1`)
- Title: a forecast of how opinion diverges after a university revokes a disciplinary decision; one-sentence summary: a short-term secondary surge of opinion, then the focus shifting from the individual to procedural justice and university governance capacity, with the opinion structure becoming more rational and institutionalized — [report chunk](https://666ghj.github.io/mirofish-demo/assets/report-DPWYBJM4.js)
- Section 1 (about 5.2k characters): the secondary surge and topic migration from the incident to procedural legitimacy. Pattern: bold sub-heading + short paragraphs for trending behavior and topic shift; "evidence chain and timeline" as new core terms; stakeholder perspective blocks (students, parents, commentators/investigators, the directly affected party); a bold "forecast conclusion" followed by five numbered predictions (including a discussion peak within 48 hours, conditional branches on whether the university adds timeline and reform details or discloses too little) and a synthesizing closing paragraph — [report chunk](https://666ghj.github.io/mirofish-demo/assets/report-DPWYBJM4.js)
- Section 2 (about 4.2k characters): differentiated behavior of agent groups: media becoming institutional interpreters, platforms activating risk-control/content restrictions and cooling algorithms, public splitting into supporters, opponents and fence-sitters (with a bulleted list of framings), ending with a bold behavioral-differentiation summary and prediction — [report chunk](https://666ghj.github.io/mirofish-demo/assets/report-DPWYBJM4.js)
- Section 3 (about 4.0k characters): governance entering an era of reversible decisions: decision-model shift, reputation risk as a new core variable (a dual bind: not revoking looks stubborn, revoking looks like yielding to pressure), four reform directions (independent appeals committee with external experts, published decision flowcharts and timelines, regular institutional audits, a crisis-communication framework serving domestic and international audiences), a domestic vs international evaluation tension, and five numbered concluding points — [report chunk](https://666ghj.github.io/mirofish-demo/assets/report-DPWYBJM4.js)
- Question types the report answers (derived from the three sections): what happens next, with time-bounded predictions (trending within 6-12 hours, a discussion peak within 48 hours); how each stakeholder or segment reacts (students, parents, media, platforms, investigators, the affected party, supporters/opponents/fence-sitters); how the framing or issue focus migrates; what the risks are (trust crisis, reputation risk, conspiracy-theory growth if disclosure is thin); conditional scenarios (if disclosure is supplemented vs insufficient); and what should change (reform directions) — [report chunk](https://666ghj.github.io/mirofish-demo/assets/report-DPWYBJM4.js)
- What is absent (computed): zero tables, images, links or footnotes; zero percent signs in the English text; the only numbers are three time windows (6, 12 and 48 hours); no probability, confidence or severity rating; no timeline graphic — [report chunk](https://666ghj.github.io/mirofish-demo/assets/report-DPWYBJM4.js)
- Language variants differ: the Chinese variant's section bodies contain 60 blockquote evidence lines (16/25/19 across the three sections) while the English variant's `outline.sections[].content` contains none (the English agent log's `section_content` events still contain 60); the English `markdown_content` (3,157 characters) is a condensed digest rather than the concatenation of the sections (about 13.4k characters), whereas the Chinese `markdown_content` (7,023 characters) matches its sections — [report chunk](https://666ghj.github.io/mirofish-demo/assets/report-DPWYBJM4.js)
- Once the report completes, the page replaces each section's text with the final report's section text, so the English deep link shows no quote blocks in the body (the rendered top of section 1 shows plain paragraphs under a bold sub-heading); the quoted evidence appears only in the right-hand timeline's tool results — [Step4Report.vue](https://raw.githubusercontent.com/666ghj/MiroFish/main/frontend/src/components/Step4Report.vue), [ReportView chunk](https://666ghj.github.io/mirofish-demo/assets/ReportView-9TOhu1ap.js), [deep link render](https://666ghj.github.io/mirofish-demo/console/report/report_888bc26a43a1)
- Generation timing in the demo log (computed): planning finished at 20.8 s; sections completed at 180.6 s, 332.8 s and 414.1 s (total 6m 54s); tool calls per section 4, 3, 3 (10 total: panorama_search 3, insight_forge 3, quick_search 2, interview_agents 2); 15 LLM responses; report created 2026-02-27 11:25:50, completed 11:32:44 — [report chunk](https://666ghj.github.io/mirofish-demo/assets/report-DPWYBJM4.js)
- Independent critique: a LinkedIn analysis notes there are no published benchmarks comparing MiroFish predictions with historical outcomes, warns that a polished detailed report can make it harder to judge whether forecasts track reality, and recommends treating outputs as scenario exploration — [LinkedIn article](https://www.linkedin.com/pulse/swarm-intelligence-comes-forecasting-how-mirofish-simulates-borish-lahve)

### Inferences
- Information architecture in one line: left = "what the model concluded", right = "how it got there". The pairing gives a readable deliverable and an inspectable process in the same viewport, which is the main reason the layout is worth emulating.
- Component inventory worth replicating (what, why): (1) outline header with one-sentence summary — fast skim; (2) collapsible numbered sections — long-document navigation and progressive disclosure; (3) stakeholder/segment sub-blocks inside sections — shows divergence between groups; (4) numbered forecast conclusions with time windows and conditional branches — actionable predictions; (5) step list + metrics (sections, elapsed, tools) — progress and effort transparency; (6) timeline with per-event elapsed time — auditability; (7) raw/structured toggle on tool results — power users can see the source text; (8) a console strip — debugging and trust.
- Opportunities MiroFish does not cover: quantified time-series of the simulated world, confidence/uncertainty per prediction, scenario comparison across parameter variations, explicit claim-to-evidence links, and exportable evidence tables. These are inferences from the absence of such elements in the cited data, not statements about what the project plans.
- The English demo variant omits the quote blocks that the writer prompt demands, so the live English page under-shows evidence relative to the Chinese original; judge the evidence presentation from the Chinese data and the right-hand timeline.

### Gaps
- No "download/export" control was visible in the rendered deep link or in the Step4Report template, although the backend exposes a report download route; export UX is unknown.
- The demo's rendered left column below the first section was not inspected visually (only the top of the page was screenshotted); sub-heading and list rendering are inferred from the renderer code and the data.

## Key Question 5: How is simulation evidence surfaced and cited (quotes, facts, entities, metrics, graph)?

### Takeaway
Evidence is surfaced in three loosely coupled places: quoted statements inside report sections (blockquotes), a per-tool "structured result" view in the timeline (facts, historical facts, entities, relation chains, sub-questions, interview Q&A with key quotes), and a clickable knowledge graph (node and edge detail panels with facts, validity dates and source episodes). There are no citation IDs or hyperlinks between the report text, the tool results and the graph; traceability is by text similarity only.

### Cited Findings
- In the report body, evidence is a blockquote paragraph (quotation marks inside) standing alone between paragraphs; the writer prompt requires translating quoted material into the report language and forbids fabricated quotes — [report_agent.py](https://raw.githubusercontent.com/666ghj/MiroFish/main/backend/app/services/report_agent.py)
- Where the quoted text comes from: tool results contain numbered "key facts / current valid facts" that are third-person statements derived from simulated posts (for example "an account posted that ..."), and interview answers; the report quotes these. In the demo the first Chinese quote equals fact #1 of the same section's panorama result — [report chunk](https://666ghj.github.io/mirofish-demo/assets/report-DPWYBJM4.js)
- Traceability measured by me (computed, automated text matching, not hand-verified): of 60 quote lines in the English agent log's section content, 50 match text in the same section's tool results (insight_forge 28, interview_agents 15, panorama_search 7) and 10 do not; for the Chinese log 26 of 60 match (the shortfall is largely translation of English-language source facts). No ID links a quote to its source record — [report chunk](https://666ghj.github.io/mirofish-demo/assets/report-DPWYBJM4.js)
- The UI turns each tool's text output into a structured view (regex parsing of the text) — [Step4Report.vue](https://raw.githubusercontent.com/666ghj/MiroFish/main/frontend/src/components/Step4Report.vue):
  - Deep Insight (insight_forge): header counts (facts / entities / relations), the analysis question and the injected scenario; tabs for key facts (numbered, first 5 shown then "show all"), core entities (chips with name, type, related-fact count and a hover summary; first 12), relation chains (source - relation - target; first 5) and sub-queries (Q1..Qn).
  - Panorama Search: header with node and edge totals; tabs for currently valid facts, historical/expired facts (an optional leading time range is split out and shown as a time tag) and entities (first 8).
  - Quick Search: header with result count and the query; a facts list, with optional edges and nodes tabs.
  - Agent Interview: header interviewed/total; one tab per agent (avatar initial plus title); an agent card (name, role, bio); the reason this agent was selected; a Q&A thread (Q1..Qn badges), answers truncated at 400 characters with a "show more" control; when both platforms answered differently a per-question switch between "World 1" and "World 2" (the Twitter-like and Reddit-like platforms); up to three key quotes (200-character cap); and a collapsible summary (500-character cap).
  - Every tool result can be toggled to its raw text.
- Tool semantics (backend): InsightForge decomposes a question into up to 5 sub-queries and returns semantic facts, entity insights and relationship chains with counts; PanoramaSearch returns all relevant nodes and edges split into currently valid facts and historical/expired facts (default limit 50); QuickSearch returns the top relevant facts (default 10); InterviewAgents asks an LLM to pick up to 5 (max 10) relevant agents from the profiles with reasons, generates questions when none are given, interviews on both platforms via the simulation's interview interface, and returns each agent's response plus key quotes and a summary — [zep_tools.py](https://raw.githubusercontent.com/666ghj/MiroFish/main/backend/app/services/zep_tools.py), [report_agent.py](https://raw.githubusercontent.com/666ghj/MiroFish/main/backend/app/services/report_agent.py)
- Scale of evidence behind the demo report: one panorama call saw a graph of 214 nodes / 918 edges with 352 currently valid and 26 historical facts; insight_forge calls reported 41 facts / 36 entities / 37 relationships (section 1) and 51 facts / 46 entities / 49 relationships (section 3); one interview call covered 5 selected agents out of 130, each asked 5 questions and answering on both platforms — [report chunk](https://666ghj.github.io/mirofish-demo/assets/report-DPWYBJM4.js)
- Interview result text structure: report-style heading, topic line, "selected N / M agents", a selection-reason list, then one block per interviewee (name and role, bio, numbered questions, one answer per platform, key quotes as blockquotes), then a summary of points of agreement and disagreement — [report chunk](https://666ghj.github.io/mirofish-demo/assets/report-DPWYBJM4.js), [Step4Report.vue](https://raw.githubusercontent.com/666ghj/MiroFish/main/frontend/src/components/Step4Report.vue)
- Graph evidence panels: clicking a node shows name, UUID, created time, attributes, summary and labels; clicking an edge shows "source -> relation -> target", UUID, label, type, the fact sentence, the source episode IDs, created time and valid-from time; self-relations are grouped into one expandable item; a legend maps entity types to colors; edge labels can be toggled — [GraphPanel.vue](https://raw.githubusercontent.com/666ghj/MiroFish/main/frontend/src/components/GraphPanel.vue), [README screenshot 3](https://raw.githubusercontent.com/666ghj/MiroFish/main/static/image/Screenshot/%E8%BF%90%E8%A1%8C%E6%88%AA%E5%9B%BE3.png), [README screenshot 6](https://raw.githubusercontent.com/666ghj/MiroFish/main/static/image/Screenshot/%E8%BF%90%E8%A1%8C%E6%88%AA%E5%9B%BE6.png)
- Time-aware facts: graph edges carry `created_at`, `valid_at`, `invalid_at`, `expired_at` and `episodes`; in the post-simulation demo graph 757 of 1,766 edges are invalidated (computed). This is what lets PanoramaSearch separate "current" from "historical" facts and describe how opinion evolved — [graph chunk](https://666ghj.github.io/mirofish-demo/assets/graph-GP6axOg6.js), [zep_tools.py](https://raw.githubusercontent.com/666ghj/MiroFish/main/backend/app/services/zep_tools.py)
- Simulation-level evidence is the raw action log (who did what, with the quoted/liked/replied text) shown only in the step-3 feed; the report does not link to it — [Step3Simulation.vue](https://raw.githubusercontent.com/666ghj/MiroFish/main/frontend/src/components/Step3Simulation.vue)
- The backend dataclasses (InsightForgeResult, PanoramaResult, AgentInterview, InterviewResult) have structured `to_dict` forms, but the agent log stores the rendered text (`to_text`), which the frontend then re-parses — [zep_tools.py](https://raw.githubusercontent.com/666ghj/MiroFish/main/backend/app/services/zep_tools.py), [report chunk](https://666ghj.github.io/mirofish-demo/assets/report-DPWYBJM4.js)

### Inferences
- Evidence is "soft-linked": report text, tool results and graph share content but not identifiers. The regex re-parsing of text tool output is fragile (it supports several label variants in two languages). For an original design the stronger pattern is typed evidence objects with stable IDs, claim-level citations, and click-through from a quote to the supporting fact, the agent, the round and the graph node.
- Facts are mostly third-person summaries stored in the memory graph, not verbatim post text; the report calls them quotes. An original design should distinguish verbatim agent text (with post ID and round) from derived facts.
- The active vs historical fact split with validity dates is a distinctive, reusable evidence concept for "how did it change over time" questions.
- Interview answers are generated by LLM-driven simulated agents inside the simulation (the tool description stresses that this is the simulation's real interview interface rather than a separate LLM role-play); they are model outputs, not observed human data. The wording is a claim in the source; the underlying nature of the agents is my inference.

### Gaps
- I did not hand-verify the quote-to-source matching; the 50/60 and 26/60 figures are only an automated approximation.
- I could not confirm whether the real (non-demo) backend ever attaches `sources` to report chat responses beyond the documented `response`, `tool_calls`, `sources` fields, because the demo mock returns only `response` and `chat_id`.

## Key Question 6: What interview / Q&A features exist after a run, and how are results displayed?

### Takeaway
After the report, step 5 ("Deep Interaction") keeps the report visible on the left and offers three tools on the right: chat with the ReportAgent, chat one-to-one with any simulated agent, and send one survey question to a chosen set of agents. In the public demo these are mocked with canned answers. During report generation the ReportAgent itself can interview agents on both platforms and embeds the Q&A in its evidence trail.

### Cited Findings
- Step 5 layout: left = the same report (read-only, collapsible sections); right = an "interactive tools" bar showing how many agents are available (the count of loaded personas; 55 in the demo data, 68 in a README screenshot) and three mode controls: chat with the Report Agent, chat with any individual in the simulated world (a dropdown listing agent username and profession), and send a survey — [Step5Interaction.vue](https://raw.githubusercontent.com/666ghj/MiroFish/main/frontend/src/components/Step5Interaction.vue), [README screenshot 5](https://raw.githubusercontent.com/666ghj/MiroFish/main/static/image/Screenshot/%E8%BF%90%E8%A1%8C%E6%88%AA%E5%9B%BE5.png)
- Report Agent chat: a tools card lists the agent's four tools (deep attribution / InsightForge, panoramic tracking / PanoramaSearch, quick retrieval / QuickSearch, virtual interview / InterviewSubAgent) with one-line descriptions; the chat shows user and agent bubbles, a typing indicator and an input box; replies can contain blockquoted statements (screenshot). The request is `POST /api/report/chat` with `simulation_id`, `message` and the last 10 messages; the backend agent answers from the finished report first, calls tools only if needed (max 1-2 per chat), and keeps answers short with conclusion first and blockquotes for key content; the response shape is `{response, tool_calls, sources}` — [Step5Interaction.vue](https://raw.githubusercontent.com/666ghj/MiroFish/main/frontend/src/components/Step5Interaction.vue), [report.py](https://raw.githubusercontent.com/666ghj/MiroFish/main/backend/app/api/report.py), [report_agent.py](https://raw.githubusercontent.com/666ghj/MiroFish/main/backend/app/services/report_agent.py), [README screenshot 5](https://raw.githubusercontent.com/666ghj/MiroFish/main/static/image/Screenshot/%E8%BF%90%E8%A1%8C%E6%88%AA%E5%9B%BE5.png)
- Single-agent chat: selecting an agent shows a profile card (handle, profession, expandable bio). Messages are sent through the batch interview endpoint with the previous six messages folded into the prompt; the reply is read from the results dictionary under `reddit_<agent_id>` or else `twitter_<agent_id>`. Separate conversation histories are kept in memory per target (Report Agent and each agent) and are not persisted — [Step5Interaction.vue](https://raw.githubusercontent.com/666ghj/MiroFish/main/frontend/src/components/Step5Interaction.vue)
- Survey: a checkbox list of all agents (name, profession; select-all and clear controls; "selected n of total"), one question box, a submit button; results are shown as one card per agent with avatar initial, name, profession, the question and the markdown-rendered answer, plus a replies count — [Step5Interaction.vue](https://raw.githubusercontent.com/666ghj/MiroFish/main/frontend/src/components/Step5Interaction.vue)
- Batch interview API: `POST /api/simulation/interview/batch` with `{simulation_id, interviews: [{agent_id, prompt}]}`; `POST /api/report/chat`; other relevant calls load report details, agent log and profiles — [api/simulation.js](https://raw.githubusercontent.com/666ghj/MiroFish/main/frontend/src/api/simulation.js), [api/report.js](https://raw.githubusercontent.com/666ghj/MiroFish/main/frontend/src/api/report.js)
- In the demo all three modes are mocked: report chat returns a fixed templated answer, and interviews return one of five templated first-person paragraphs per language keyed by agent index; the demo notice says deep interaction is not connected to an LLM — [simulation chunk](https://666ghj.github.io/mirofish-demo/assets/simulation-9tkhYgYX.js), [report chunk](https://666ghj.github.io/mirofish-demo/assets/report-DPWYBJM4.js), [main bundle i18n](https://666ghj.github.io/mirofish-demo/assets/index-BnqFA15a.js)
- During report writing the `interview_agents` tool is the pre-report equivalent: it interviews up to 5 agents chosen for topic relevance and returns Q&A per platform, key quotes and a summary, displayed in the timeline as agent tabs and a Q&A thread (see Key Question 5) — [zep_tools.py](https://raw.githubusercontent.com/666ghj/MiroFish/main/backend/app/services/zep_tools.py), [Step4Report.vue](https://raw.githubusercontent.com/666ghj/MiroFish/main/frontend/src/components/Step4Report.vue)
- Third-party coverage is thin on the interaction UI: a LinkedIn analysis lists three interaction modes (enter the simulated world, query individual agents, interrogate the ReportAgent) plus a "god's-eye" ability to change conditions, without describing the interface; an apidog write-up mentions only the interview tool, describing it as live interviews with running agents over inter-process communication, during or after runs, and does not mention chat or survey modes — [LinkedIn article](https://www.linkedin.com/pulse/swarm-intelligence-comes-forecasting-how-mirofish-simulates-borish-lahve), [apidog write-up](https://apidog.com/blog/what-is-mirofish/)

### Inferences
- Why the three modes are useful: the ReportAgent chat is for "explain/why" questions grounded in the report and graph; single-agent chat is for qualitative probing of a persona; the survey is for quick pseudo-polling across many personas. Together they let a user stress-test a conclusion without rerunning the simulation.
- Interactive Q&A depends on the simulation environment still being reachable (the backend's interview-tool description states it requires the OASIS simulation environment to be running; see [report_agent.py](https://raw.githubusercontent.com/666ghj/MiroFish/main/backend/app/services/report_agent.py)), which is consistent with history replay excluding step 5. An original design that stores personas and recorded run state could support interviews without a live process, at the cost of re-instantiating agents.
- Answers from a survey are not statistically meaningful samples of any real population; a design should label them as simulated opinions.

### Gaps
- I could not exercise real (non-mock) chat, interview or survey behavior; response shapes beyond what the Vue code reads (`response`/`answer` fields and the `results` dictionary) are unverified.
- The demo does not show the "chat with a single agent" or survey UI rendered; descriptions come from source and a README screenshot of the report-agent chat only.

## Key Question 7: Which visualization libraries and chart types are used?

### Takeaway
The only data visualization is a D3 v7 force-directed knowledge graph rendered in SVG; everything else is text, tables of facts, badges, progress counters, tabs and a timeline. No chart, word-cloud, 3D or other graph library is present in the demo bundle or in the upstream dependencies.

### Cited Findings
- Upstream frontend dependencies are only axios, d3 (^7.9.0), vue (^3.5), vue-i18n and vue-router — [frontend/package.json](https://raw.githubusercontent.com/666ghj/MiroFish/main/frontend/package.json)
- A search of every downloaded demo chunk found no chart or visualization library markers (echarts, chart.js, highcharts, plotly, apexcharts, wordcloud, vis-network, cytoscape, three.js, sigma); a shared vendor chunk contains the D3 modules (dispatch, drag, selection, zoom) used by the graph — [demo chunks](https://666ghj.github.io/mirofish-demo/assets/console-vendor-Iq9OOQdm.js), [ConsoleLayout chunk](https://666ghj.github.io/mirofish-demo/assets/ConsoleLayout-B7Ulk4ZY.js)
- Graph view details: D3 force simulation (link force with distance, many-body repulsion, centering, collision radius, weak x/y pull); zoom/pan with a bounded scale; draggable nodes; node color assigned per entity type from a 10-color categorical palette in order of first appearance (nodes whose only label is the generic "Entity" are one group), a legend of entity types, curved arcs for multiple parallel edges between the same pair, grouped self-loops, optional edge labels, hover highlight, click-to-select detail panels, a refresh button and a maximize button. For graphs over 150 nodes the demo build raises the simulation's alpha-decay so layout settles faster — [GraphPanel.vue](https://raw.githubusercontent.com/666ghj/MiroFish/main/frontend/src/components/GraphPanel.vue), [ConsoleLayout chunk](https://666ghj.github.io/mirofish-demo/assets/ConsoleLayout-B7Ulk4ZY.js)
- Scale shown in screenshots: graphs of several hundred to a few thousand nodes with dense hairball layouts; the full-width graph mode lets the node-detail panel float over the canvas — [README screenshot 2](https://raw.githubusercontent.com/666ghj/MiroFish/main/static/image/Screenshot/%E8%BF%90%E8%A1%8C%E6%88%AA%E5%9B%BE2.png), [README screenshot 6](https://raw.githubusercontent.com/666ghj/MiroFish/main/static/image/Screenshot/%E8%BF%90%E8%A1%8C%E6%88%AA%E5%9B%BE6.png)
- Other visual encodings: step dots and connector lines (workflow), per-agent mini bars (activity level), a 24-hour active-hours strip, stance and action-type badges, topic chips, count "stat" cards and tabs; text uses a custom regex markdown renderer rather than a markdown library — [Step2EnvSetup.vue](https://raw.githubusercontent.com/666ghj/MiroFish/main/frontend/src/components/Step2EnvSetup.vue), [Step3Simulation.vue](https://raw.githubusercontent.com/666ghj/MiroFish/main/frontend/src/components/Step3Simulation.vue), [markdown chunk](https://666ghj.github.io/mirofish-demo/assets/markdown-Cxda3kyx.js)
- Typography loaded by the shell: Inter, Space Grotesk, JetBrains Mono, Fira Mono, Noto Sans SC and Caveat; the rendered report title is set in a serif face — [site root](https://666ghj.github.io/mirofish-demo/), [deep link render](https://666ghj.github.io/mirofish-demo/console/report/report_888bc26a43a1)
- The marketing page uses a decorative crowd animation built from a set of 105 avatar illustrations; it is not part of the console — [main bundle](https://666ghj.github.io/mirofish-demo/assets/index-BnqFA15a.js), [peeps manifest](https://666ghj.github.io/mirofish-demo/peeps/manifest.json)

### Inferences
- Chart types actually used: network/force graph only. Chart types not used anywhere (line, bar, area, heatmap, sankey, word cloud, treemap) are the obvious room for an original design to add value: event volume by round, sentiment/stance distribution over time, per-segment activity, influence rankings, action-type mix per platform, and a topic/hashtag trend — all derivable from the recorded action data described in Key Question 8.
- A force graph with 300-2,000 nodes is hard to read without filtering; MiroFish offers only type colors, label toggling and click-through, so entity-type filters, search and neighborhood highlighting would be improvements rather than parity requirements.

### Gaps
- Whether the real (non-demo) deployment adds any chart library at build time is unknown; I only inspected the demo bundle and the upstream `package.json`.

## Key Question 8: What are the JSON data shapes (report, agent log, graph, ontology, personas, config, run status, actions, interview/chat)?

### Takeaway
All shapes below are what the demo embeds (identical to the backend API contract unless marked "mock"). The report is a small JSON (outline plus markdown); the evidence trail is a flat event log with text results; the graph is a node/edge list with temporal edge fields; the simulation is described by a config object, persona list and a flat action log.

### Cited Findings
#### Report object (`GET /api/report/{id}`, demo `report-*.js`)
```
{
  report_id: string,                 // "report_888bc26a43a1"
  simulation_id: string,
  graph_id: string,
  simulation_requirement: string,    // the user's natural-language prediction question
  status: "completed",               // backend enum: pending | planning | generating | completed | failed
  outline: {
    title: string,
    summary: string,                 // one sentence
    sections: [ { title: string, content: string } ]   // content = markdown, no headings; bold lines as sub-headings; "> quote" lines
  },
  markdown_content: string,          // assembled "# title / > summary / --- / ## section ..." document
  created_at: ISO string,            // present in the Chinese variant only (EN variant has 7 keys, ZH has 10)
  completed_at: ISO string,
  error: string | null
}
```
— [report chunk](https://666ghj.github.io/mirofish-demo/assets/report-DPWYBJM4.js), [report_agent.py](https://raw.githubusercontent.com/666ghj/MiroFish/main/backend/app/services/report_agent.py)

#### Agent log (`GET /api/report/{id}/agent-log?from_line=N`) and console log (`.../console-log?from_line=N`)
```
envelope: { logs: [...], total_lines: number, from_line: number, has_more: bool }
agent log line: {
  timestamp: ISO string, elapsed_seconds: number, report_id: string,
  action: "report_start" | "planning_start" | "planning_complete" | "section_start" | "llm_response"
        | "tool_call" | "tool_result" | "section_content" | "section_complete" | "report_complete",   // backend also logs errors
  stage: "pending" | "planning" | "generating" | "completed",
  section_title: string | null, section_index: number | null,   // 1-based
  details: {   // by action:
    report_start:      { simulation_id, graph_id, simulation_requirement, message }
    planning_complete: { message, outline: { title, summary, sections: [ { title, content: "" } ] } }
    llm_response:      { iteration, response /* raw LLM text: tool-call JSON or final answer */, response_length, has_tool_calls, has_final_answer, message }
    tool_call:         { iteration, tool_name, parameters: { query | interview_topic | report_context | include_expired | limit | max_agents }, message }
    tool_result:       { iteration, tool_name, result /* markdown-ish TEXT */, result_length, message }
    section_content:   { content, content_length, tool_calls_count, message }
    section_complete:  { content /* prefixed with "## title" */, content_length, message }
    report_complete:   { total_sections, total_time_seconds, message }
  }
}
console log line: string, e.g. "[11:31:49] INFO: InsightForge complete: 51 facts, 46 entities, 49 relationships"
```
Demo counts (computed): 48 agent-log events (report_start 1, planning_start 1, planning_complete 1, section_start 3, llm_response 15, tool_call 10, tool_result 10, section_content 3, section_complete 3, report_complete 1); 238 console lines — [report chunk](https://666ghj.github.io/mirofish-demo/assets/report-DPWYBJM4.js), [api/report.js](https://raw.githubusercontent.com/666ghj/MiroFish/main/frontend/src/api/report.js), [report.py](https://raw.githubusercontent.com/666ghj/MiroFish/main/backend/app/api/report.py)

#### Tool tool_result text formats and what the UI extracts (parsed by regex in the frontend)
```
insight_forge  -> { query, simulationRequirement, stats:{facts,entities,relationships}, subQueries[], facts[],
                    entities:[{name,type,summary,relatedFactsCount}], relations:[{source,relation,target}] }
panorama_search-> { query, stats:{nodes,edges,activeFacts,historicalFacts}, activeFacts[], historicalFacts[], entities:[{name,type}] }
quick_search   -> { query, count, facts[], edges:[{source,relation,target}], nodes:[{name,type}] }
interview_agents-> { topic, agentCount:"5 / 130", successCount, totalCount, selectionReason, summary,
                    interviews:[{ num, title, name, role, bio, selectionReason, questions[], twitterAnswer, redditAnswer, quotes[] }] }
```
Backend structured equivalents (dataclasses): InsightForgeResult {query, simulation_requirement, sub_queries[], semantic_facts[], entity_insights[], relationship_chains[], total_facts, total_entities, total_relationships}; PanoramaResult {query, all_nodes[], all_edges[], active_facts[], historical_facts[], total_nodes, total_edges, active_count, historical_count}; AgentInterview {agent_name, agent_role, agent_bio, question, response, key_quotes[]}; InterviewResult {interview_topic, interview_questions[], selected_agents[], interviews[], selection_reasoning, summary, total_agents, interviewed_count} — [Step4Report.vue](https://raw.githubusercontent.com/666ghj/MiroFish/main/frontend/src/components/Step4Report.vue), [ReportView chunk](https://666ghj.github.io/mirofish-demo/assets/ReportView-9TOhu1ap.js), [zep_tools.py](https://raw.githubusercontent.com/666ghj/MiroFish/main/backend/app/services/zep_tools.py)

#### Knowledge graph (`GET` graph data; demo `graph-*.js`)
```
{ graph_id, node_count, edge_count,
  nodes: [ { uuid, name, labels: ["Entity", "<EntityType>"], summary, attributes: { ... per-type ... }, created_at } ],
  edges: [ { uuid, name /* relation type, e.g. RELATES_TO */, fact /* sentence */, fact_type,
             source_node_uuid, target_node_uuid, source_node_name, target_node_name, attributes: {},
             created_at, valid_at, invalid_at: ISO | null, expired_at: ISO | null, episodes: [uuid] } ] }
mock memory-update variant adds: loading_progress, loading_completed
```
Demo snapshots (computed): base graph 132 nodes / 222 edges (types: Entity 56, University 18, Organization 13, MediaOutlet 12, Student 10, Alumni 6, Professor 6, Person 4, LegalAuthority 3, OpinionLeader 3, GovernmentAgency 1; 33 invalidated edges; top relations RELATES_TO 46, REPORTS_ON 11, ISSUES_STATEMENT_ON 11, CRITICIZES 9). Post-simulation graph 341 nodes / 1,766 edges (Entity 129, Student 50, University 43, Organization 33, Alumni 18, Person 17, MediaOutlet 14, Professor 13, OpinionLeader 11, LegalAuthority 9, GovernmentAgency 4; 757 invalidated edges; RELATES_TO 899, CRITICIZES 258, REPORTS_ON 136, ISSUES_STATEMENT_ON 74, STUDIES_AT 50, SUPPORTS 35) — [graph chunk](https://666ghj.github.io/mirofish-demo/assets/graph-GP6axOg6.js), [GraphPanel.vue](https://raw.githubusercontent.com/666ghj/MiroFish/main/frontend/src/components/GraphPanel.vue)

#### Project and ontology
```
{ project_id, name, status: "graph_completed", created_at, updated_at,
  files: [ { filename, size } ], total_text_length, chunk_size, chunk_overlap,
  ontology: { entity_types: [ { name, description, attributes: [ { name, type: "text", description } ], examples: [string] } ],
              edge_types:   [ { name, description, source_targets: [ { source, target } ], attributes: [] } ] },
  analysis_summary, graph_id, graph_build_task_id, simulation_requirement, error }
graph-build task (mock): { task_id, status: "processing"|"completed", progress: 0-100, result: { graph_id } | null }
```
— [graph chunk](https://666ghj.github.io/mirofish-demo/assets/graph-GP6axOg6.js), [simulation chunk](https://666ghj.github.io/mirofish-demo/assets/simulation-9tkhYgYX.js)

#### Personas (`GET /api/simulation/{id}/profiles`) and setup progress
```
{ simulation_id, platform: "reddit", count, total_expected, is_generating, file_exists, file_modified_at,
  profiles: [ { user_id, username, name, bio, persona /* long narrative */, karma, created_at,
                age, gender, mbti, country, profession, interested_topics: [string] } ] }
prepare status (mock): { task_id, status, progress, phase, message: "[i/5] stage",
  progress_detail: { current_stage, current_stage_name, stage_index, total_stages, current_item, total_items, item_description },
  result, already_prepared }
```
— [simulation chunk](https://666ghj.github.io/mirofish-demo/assets/simulation-9tkhYgYX.js), [api/simulation.js](https://raw.githubusercontent.com/666ghj/MiroFish/main/frontend/src/api/simulation.js)

#### Simulation config (`GET /api/simulation/{id}/config`)
```
{ simulation_id, project_id, graph_id, simulation_requirement,
  time_config: { total_simulation_hours, minutes_per_round, agents_per_hour_min, agents_per_hour_max,
                 peak_hours[], peak_activity_multiplier, off_peak_hours[], off_peak_activity_multiplier,
                 morning_hours[], morning_activity_multiplier, work_hours[], work_activity_multiplier },
  agent_configs: [ { agent_id, entity_uuid, entity_name, entity_type, activity_level, posts_per_hour, comments_per_hour,
                     active_hours[], response_delay_min, response_delay_max, sentiment_bias, stance, influence_weight } ],
  event_config: { initial_posts: [ { content, poster_type, poster_agent_id } ], scheduled_events: [], hot_topics: [string], narrative_direction: string },
  twitter_config: { platform, recency_weight, popularity_weight, relevance_weight, viral_threshold, echo_chamber_strength },
  reddit_config:  { same fields },
  llm_model, llm_base_url, generated_at, generation_reasoning }
```
— [simulation chunk](https://666ghj.github.io/mirofish-demo/assets/simulation-9tkhYgYX.js)

#### Run status and actions (`GET .../run-status`, `.../run-status/detail`)
```
run-status: { simulation_id, runner_status: "idle"|"running"|"completed"|"stopped", current_round, total_rounds,
              simulated_hours, total_simulation_hours, progress_percent,
              twitter_current_round, reddit_current_round, twitter_simulated_hours, reddit_simulated_hours,
              twitter_running, reddit_running, twitter_completed, reddit_completed,
              twitter_actions_count, reddit_actions_count, total_actions_count,
              started_at, updated_at, completed_at, error, process_pid }
detail adds: { all_actions[], twitter_actions[], reddit_actions[], recent_actions[], rounds_count }
action: { round_num, timestamp, platform: "twitter"|"reddit", agent_id, agent_name, action_type,
          action_args: {...}, result: null, success: bool }
action_args by type (observed):
  CREATE_POST {content} | CREATE_COMMENT {content, comment_id}
  QUOTE_POST {quoted_id, new_post_id, original_content, original_author_name, quote_content}
  REPOST {new_post_id, original_content, original_author_name}
  LIKE_POST {post_id, like_id, post_content, post_author_name} | DISLIKE_POST {post_id, dislike_id, post_content, post_author_name}
  LIKE_COMMENT / DISLIKE_COMMENT {comment_id, comment_content, comment_author_name}
  FOLLOW {follow_id, target_user_name} | SEARCH_POSTS {query} | DO_NOTHING {}
```
— [simulation chunk](https://666ghj.github.io/mirofish-demo/assets/simulation-9tkhYgYX.js), [api/simulation.js](https://raw.githubusercontent.com/666ghj/MiroFish/main/frontend/src/api/simulation.js)

#### History list item (`GET /api/simulation/history`)
```
{ simulation_id, project_id, project_name, simulation_requirement, status, entities_count, profiles_count,
  entity_types: [string], created_at, updated_at, total_rounds, current_round, report_id, version, files: [ { filename } ] }
```
— [simulation chunk](https://666ghj.github.io/mirofish-demo/assets/simulation-9tkhYgYX.js), [api/simulation.js](https://raw.githubusercontent.com/666ghj/MiroFish/main/frontend/src/api/simulation.js)

#### Interaction payloads
```
POST /api/report/chat       req { simulation_id, message, chat_history: [ {role, content} ] }  (UI sends last 10)
                            res { success, data: { response, tool_calls, sources } }           (demo mock: { response, chat_id })
POST /api/simulation/interview/batch  req { simulation_id, interviews: [ { agent_id, prompt } ] }
                            res data.result.results = { "<platform>_<agent_id>": { agent_id, agent_name?, response } }
```
— [report.py](https://raw.githubusercontent.com/666ghj/MiroFish/main/backend/app/api/report.py), [Step5Interaction.vue](https://raw.githubusercontent.com/666ghj/MiroFish/main/frontend/src/components/Step5Interaction.vue), [report chunk](https://666ghj.github.io/mirofish-demo/assets/report-DPWYBJM4.js), [simulation chunk](https://666ghj.github.io/mirofish-demo/assets/simulation-9tkhYgYX.js)

### Inferences
- A minimal equivalent data model for an original design: Report {outline, sections[], claims[] with evidence refs}, EvidenceItem {id, type: fact | post | interview_quote | entity | relation, text, source_agent, round, valid_from, valid_to}, Graph {nodes, edges with validity interval}, Persona, SimConfig, ActionLog {round, platform, agent, type, args}, RunStatus. MiroFish's own shapes already contain the ingredients except the claim-level evidence references.
- The action log is flat and timestamped by round, so per-round volume, action-type mix, per-agent activity and per-platform comparisons are all directly computable without new instrumentation.
- Because the report log stores tool output as text and the UI parses it with regexes in two languages, an original design should store structured evidence at generation time to avoid that fragility.

### Gaps
- The exact real-backend payload for `interview/batch` (beyond the `results` dictionary read by the UI) and for `report/chat` `sources` content was not observed; mock payloads are narrower.
- `status` values other than `completed` for the report come from the backend enum, not from demo data; the demo only contains a completed report.
