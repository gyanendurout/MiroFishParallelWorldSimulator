# Parallel World Simulator — build status and next steps

> **For Claude (resume instructions):** Read `CLAUDE.md`, then this file, then the tail of `docs/plans/2026-10-18-cross-lane-addendum.md` (binding rulings, newest at the bottom), then `task_plan.md`. Run the "Resume procedure" below before dispatching any work. Execution model: superpowers `subagent-driven-development` — one implementer subagent per task group, then ONE reviewer subagent doing spec-compliance then code-quality in sequence, then a fix cycle by the same implementer, then merge. Lanes with disjoint folders run in parallel; parallel implementers use git worktrees (`isolation: "worktree"`); the engine lane may run directly on `main` when it is the only writer there.

> **Latest (2026-10-28):** ALL BUILD LANES MERGED. Phase 5 security done (0 critical/high; L1–L5 fixed `a806a8a`; M1 `/access` page in the UI merge); UI cut-over T4.7 merged (stubs/fixtures/`USE_FIXTURES` removed). Full verification on `main`: `pnpm check` green (2,808 tests / 291 files, lib coverage 97.6/88.0/97.1/98.6, build OK), e2e `CI=1` 1 worker 66 passed / 2 runtime-guard skips. AgentShield A 97/100. **Phase 7 DONE (2026-10-28):** codemaps regenerated from `1bc6290`, `docs/MEMORY.md` refreshed, graphify run (code under app/lib/features/components, AST only: 5,811 nodes, 17,675 edges, 148 communities; `graphify-out/` local and uncommitted), docs-keeper backlog applied, `docs/HANDOFF.md`, `CHANGELOG.md` (v0.1.0), README and `docs/DEPLOYMENT.md` checked against `lib/config/env.ts`. Nothing is pushed; remaining work is the owner checklist in `docs/HANDOFF.md`. Owner items: `.env.example` still has a commented `# USE_FIXTURES=1` line (agent lacked permission); 390 px log bar can overlap the Replica select; stale worktree folders agent-a95f9e…, agent-af1c36…, agent-acd31a… to delete.

Snapshot taken: 2026-10-19 (pre-restart, all 4 agents stopped at clean commits) · `main` = merge of T1.9 (see `git log -1`); engine lane last at `1fe0e4e` · last full gate on main: 1,048 tests green at `8e6a7ba` (G3 has added more since) · coverage gate 80% on `lib/**` enforced by `pnpm test:coverage` (actual ≈ 97/89/95/98).

---

## 1. Done (merged on `main`, reviewed)

| Area | What | Key commits |
|---|---|---|
| Research + design | 5 research notes, synthesized report, DESIGN v0.4 (owner-approved), full spec set, 25 ADRs | `fdfca81`, `faea5c9` |
| Plans | master plan + Phase 1/2/3/4 plans (48k lines, code pre-verified), cross-lane addendum | `7f81795`, `0882c29`, `6ccfded`, `9cfc5ee` |
| Phase 0 scaffold | Next 16.4 / React 19.3 / TS 5 / Tailwind 4 / shadcn Base UI / AI SDK 7 / Drizzle 0.45 + PGlite / Inngest 4 / Vitest 5 / Playwright 1.64; zero-setup local mode | `fdfca81` |
| T1.0 hardening | canonical env (`ENV_TUNABLES`), `AppError` hierarchy, redacting logger, scripts, Playwright :3100 | `e74e9a6`, `a220248`, `5e007a9` |
| T1.2 schemas | two-layer Zod contracts (`*LLMSchema` + strict + repair), 20 modules | `81327df`…`d405ccb`, fixes `393364e` |
| T1.1 database | 23 tables, enums, state machines, repositories (now 112 keys), migrations 0000–0002 | `b16c2db`…`20c6d54`, fixes `6b6d124` |
| Lane A | templates/examples/schedules (T1.6), AI layer + deterministic mock provider (T1.3) | merge `43d50e9`, fixes `b6edf23` |
| Lane B | job drivers (Inngest + inline), progress, dispatcher (T1.4); ingest parsers, SSRF-guarded fetch, chunker (T1.5) | merge `3f91385`, `6836289` |
| T1.7 Phase 1 exit | coverage gate, patch schema, `*_IDS` rename, FK indexes, seed `base_like_count`, `materializeSeeds`, retry-after mapping | `3e9026d`, `70bcce3`, `eda7811` |
| T1.8 hardening | ReDoS fixes, DOCX/PDF/HTML bounds, chunker half-window rule, idempotent Inngest failure path, logging, fetch hygiene | merge `381fc78` |
| Phase 2 G1 | contract check, engine RNG streams, engine context/constants/helpers, staging table + run reads | `2815902`…`ba16f11`, fixes `97f4a16` |
| Phase 2 G2 | prepareSeed, knowledge normalise/merge/salience, extraction prompts + snapshots, extraction job steps | `12c2fb5`…`079ee24`, fixes `d5236e2`, `8e6a7ba` |
| Phase 2 G3 (partial) | T2.3a, T2.3b, T2.4a, T2.4b committed; T2.4c, T2.4d, T2.5a, T2.5b in progress | `b434a65`, `b8b4cb1`, `82591a7`, `f9730d7` |

---

## 2. Lanes at snapshot time (all 4 agents STOPPED at clean commits; nothing uncommitted anywhere)

| Lane | Task | Where | Resume at |
|---|---|---|---|
| A (engine) | G3 = T2.3a–b, T2.4a–d, T2.5a–b | `main` (STOPPED CLEANLY at `1fe0e4e`, 97 files / 1,120 tests; tree clean) | **T2.4d** (plan lines 3493–3659), then T2.5a (3660–3951), T2.5b (3952–4394), then `pnpm build` once |
| C (UI) | T4.1 = Tasks 4.0.1, 4.1.1–4.1.17 | **COMPLETE** on branch `worktree-agent-ae613239ed62ea971` at `783a716` (89 files / 1,207 tests on that branch; lint/typecheck/build/check:tokens/e2e 9/9 green; tree clean) | Two-stage review (Sonnet; load `dataviz`/`ui-ux-pro-max` context), fix cycle, merge into `main`, then **T4.2.1** |
| B (API) | T3.1 = Tasks 1–11 | branch `worktree-agent-a00f37891221e7c46` at `f348d2e` (Tasks 1–9 committed; tree clean) | **Task 10** (nonce CSP + access gate in `proxy.ts`, plan lines 1794–1969) then Task 11 (static headers, 1970–2034), `pnpm build`, review, merge |
| B (hardening) | T1.9 = parser-guard bypass fixes | **COMPLETE and MERGED into `main`** (branch `worktree-agent-aa93c602a727da30a` at `c7db789`; 1,019 tests on that branch; lint/typecheck green on the merged main) | Two-stage review of `c7db789` (fix-forward), then remove the worktree |

All work is committed. Open worktrees/branches: UI (`worktree-agent-ae613239ed62ea971`, T4.1 complete, awaiting review+merge) and API (`worktree-agent-a00f37891221e7c46`, Tasks 1–9, resume at Task 10). The T1.9 worktree is merged and can be removed.

---

### Engine lane resume notes (from the G3 implementer; its scratch drafts may not survive the restart)
- T2.4d adaptations to re-apply: actor handles via `normalizeHandle(actor.key, actor.name, "actor")` (not `.slice(0, 20)`); stance texts cut with the code-point-safe `truncate`; use the exported persona bounds `MAX_PERSONA_INTERESTS` / `MAX_STANCE_CHARS` from `persona.ts`; add an integration test where a tampering client (wrong echoes, injected numbers) still yields exactly the sampled attributes plus one `persona.attribute_mismatch` event.
- T2.5b must: write seed templates with both `likeCount` and `baseLikeCount`; in `lib/db/repositories/posts.ts` set the copy's `base_like_count` from the template's `like_count` and add `baseLikeCount` to `POST_CONTENT_COLUMNS`; add the partial unique index `(run_id, origin_post_id) where origin_post_id is not null` via `pnpm db:generate --name posts_origin_unique` (DATA_MODEL §4.13 and ENGINE §5.4 first) and make it the conflict arbiter of `materializeSeeds` (drizzle `where` predicate in the conflict clause); add the world determinism check (same mock world built twice → identical agent attributes and follow graph).
- For G4: `ctx.ai` now defaults the step signal (a caller-provided signal is combined, never replaced); `feedHalfLifeHours` is on `ctx.limits`; `splitPrefix` keys on the first "## Who you are" marker — re-render block A from the spec in the turn step rather than splitting rendered text; the shared `Json` type lives in `lib/utils/json.ts`.

### API lane notes (from the T3.1 implementer; Tasks 1–9 done at `f348d2e`, 90 files / 1,135 tests on that branch)
- Fixed limits live in the `API_LIMITS` table in `lib/config/limits.ts` (keyed by error `limit` names); env-overridable ones via `getEnv()`; per-file upload cap is `INGEST_LIMITS.maxUploadBytes`. Test helper is `setupApiDatabase` (not `useApiDatabase`); log assertions read console spies (the logger object is frozen). Registry is 113 keys (`health.check` added) — every new repository method must be added to `registry.test.ts`.
- Task 10 (nonce CSP + gate in `proxy.ts`) will block inline scripts on prerendered pages until the root layout reads `x-nonce` (makes pages dynamic) — coordinate with Lane C when merging T4.1/T4.2. Health may report the database down on a cold PGlite boot (Playwright retries). Docs stale until Task 29: API.md §9 CSP row, ARCHITECTURE §10.6 header values. ARCHITECTURE §9.4 guards still unimplemented: "Inngest on Vercel requires both keys", LOG_PROMPTS production warning (add to T3.3 or Phase 5).

### UI lane notes (from the T4.1 implementer)
- Plan decisions PD-01..PD-39 and gaps G1–G14 are recorded in `docs/UI_DESIGN_SYSTEM.md` §11.8. `cn` comes from `@/lib/utils`; keep `formatSimLabel` (there is no `formatSimClock` — later plan code must adapt); `buttonVariants` lives in `components/ui/button-variants.ts`; `TrajectoryFigure` takes function props so server pages need a client wrapper; Base UI Switch/Checkbox get their accessible name from a wrapping `<label>` only after hydration (use `aria-labelledby` when needed); `E2E_PORT` defaults to 3100 and e2e `PGLITE_DIR` to `memory://`; only `@testing-library/dom` was added.
- Fixed in the exit review: CSV formula injection guard (Lane B's server CSV export must use the same guard), table-twin `sortKey` sorting, toast/confirm/replica-status a11y, trajectory end-label placement. Deferred LOW/MEDIUM items are listed in that lane's report; `not-found.tsx` and `error.tsx` do not exist yet (skip-link target).

### T1.9 item list (so it survives the restart)
HIGH: (1) HTML depth/element counting via htmlparser2's own `Parser` (linkedom's), throw `tooComplex()` at depth > 100 or > 100k elements; `htmlparser2` direct dependency; regression payloads: `<svg><desc/>`×N, `<svg><g a=/>`×N, `<div ></div>`×N, lowercase `<![cdata[`+divs, `<a b=c= "x>`+divs, `<!-->`/`<!--->` tricks, VT/NBSP in tag names, `x==">`, foreign-content integration elements; seeded differential fuzz vs linkedom's real DOM depth; iterative DOM-depth check before Readability. (2) DOCX budget through JSZip (`loadAsync` + `nodeStream()` byte counting against the shared 10 MiB budget, destroy on overflow); `jszip` direct dependency; EOCD sanity (`eocdPos === cdOffset + cdSize`, record count equals consecutive records, no zip64, no duplicate names) → `corrupt_file`; crafted hidden-4th-record and offset-shift fixtures. (3) Chunker whitespace fallback obeys the half-window rule, else hard cut; JSONL-like and long-token tests → ~27–30 chunks < 100 ms.
MEDIUM: PDF — no exemption by declared `/Subtype /Image` (own larger cap), drop `cmf >> 4 <= 7`, refuse multi-entry `/Filter` arrays and nested zlib, zlib data error → `corrupt_file`, raw-length bound on extracted text; document residual risk + Worker-thread isolation in ROADMAP v1.1. `InlineDriver.drain()`: throw `InternalError` 503 when `kick()` leaves no worker; `enqueue()` surfaces failed schedules; always-throwing-scheduler test.
LOW: parser `unreadable()` factories carry `cause`; `logger.warn("job step retry", …)` on non-final failures; per-attempt time slice for address failover; `html.ts` magic `64` → constant; API.md `LIMIT_EXCEEDED.details.reason?`; API §6.2 `onFailure` must be idempotent; soften ARCHITECTURE §10.3 claims; hostile tests `runs=1`, 1,000 ms budget for the slowest, hermetic refused-port test.

## 3. Resume procedure (fresh session)
1. `git status --short` on `main` and in each worktree; `git worktree list`; `git log --oneline -10` on each branch.
2. For any tree with uncommitted changes: if the change set is a coherent finished sub-task with green tests, commit it with a pathspec commit; otherwise `git stash push -u -m "interrupted <task>"` (or discard) and re-run that sub-task from the plan.
3. Merge finished branches into `main` (`git merge --no-ff <branch>`), then run `pnpm lint && pnpm typecheck && pnpm test:coverage`.
4. Remove finished worktrees: `git worktree remove --force <path>`; on Windows "Filename too long" use `node -e "require('fs').rmSync('<path>',{recursive:true,force:true})"` then `git worktree prune`; delete the branch.
5. Dispatch the next items from §4 with the same prompt shape used so far (plan file + line ranges + addendum sections + rules + report format). **Model routing is cost-sensitive (owner preference, see CLAUDE.md):** Sonnet for coordinator, UI, API routes, routine engine modules, tests, docs, harness and all reviews; Opus only for engine core (T2.6, T2.9, T2.11), the security review, and new design decisions. Implementers run their own two-stage reviewer subagent and fix Important+ findings before reporting.
6. After each group: reviewer (spec stage, then quality stage) → fix cycle → merge → record rulings in the addendum → update `progress.md`.

First command after the restart: `pnpm install --frozen-lockfile` (T1.9 added `htmlparser2` and `jszip`; worktrees need it too). Then `pnpm lint && pnpm typecheck && pnpm test:coverage` on `main` to confirm the merged tree is green before dispatching work.

Useful commands: `pnpm dev` (zero-setup), `pnpm check` (all gates), `pnpm test:e2e` (port 3100; UI lane uses `E2E_PORT=3101`), `pnpm db:reset` (local PGlite dirs created before T1.7 must be reset).

---

## 4. Next to do (in order per lane; lanes run in parallel)

### Lane A — engine (`docs/plans/2026-10-18-phase-2-engine.md`; line ranges in the headings list)
1. ~~Finish G3~~ DONE 2026-10-24 (`a03c65e`, `92dc9c8`, `3ad390a`, `fcb8678`, review fix `ecb0b17`; 1,495 tests). Deferred G3 Minors: `communities.member_count` counts actors; three functions 52–54 lines; raw Zod error on corrupt reused spec; template re-upsert like_count; community seed author fallback; missing edge tests. Helpers for later: `brandMentionsOf` in `rounds/brands.ts`, `gini` in `metrics/gini.ts`, `sampledFromRow` in `social-graph/steps.ts`; actors belong to ≤ 3 communities. Original note: T2.5b must write `baseLikeCount` on seed templates and may touch `lib/db/repositories/posts.ts` per the addendum ("T1.7 review … corrections").
2. Review G3 (two-stage) → fix cycle.
3. ~~G4~~ DONE 2026-10-24 (`e09a92e`..`780f93b`, review fix `0e66b72`; 1,653 tests). Deferred G4 Minors: world-variable strings in the agent-turn facts line not wrapped as untrusted; `MAX_SEED_CHARS` has no max; extract batch reads full staging rows; own-action order approximate; reply time clamp near window end. Original note: `fix(engine): G2 review follow-ups` first (addendum "G2 review (READY)"), then T2.6a–i (round schedules, activation, feed/forum ranking, opinion update, forum titles in the turn contract, action application, memory, agent-turn prompt, turn view). Reviewer: Opus.
4. ~~G5~~ DONE 2026-10-24 (`390d879`..`24810e6`, fix `d7906d8`; 2,016 tests). Deferred G5 Minors: baseline sentiment null propagation; segment n vs state rows; `final` cut at earliest-capped replica (say so in report/UI); cost gate omits first-turn cache write; missing repost E-I / order-invariance tests. Original: T2.7a–d (round metrics, bands/aggregation/lift, group status, run scope/gates/narratives).
5. ~~G6~~ DONE 2026-10-24 (`19ad2f5`, `135b11d`, `25f508f`, fix `6cc08a9`; 2,050 tests; resume == uninterrupted digest). T2.10a–b merged (`4c8425d`). Running: G7 on main (Sonnet), T2.10c–e (Sonnet, worktree), T2.9a–b (Opus, worktree). G6 was (run init incl. `posts.materializeSeeds` first, round inputs/events, turn inputs/batch step, settle step, full replica in mock mode).
6. G7 = T2.8a–c (cost estimate, digest/finalize/failure, cancel/resume/cost cap).
7. G8a = T2.9a–f (report engine) ∥ G8b = T2.10a–e (interviews, PSM/Gabor-Granger, panels, streamed chat) — separate worktrees.
8. ~~G9~~ DONE 2026-10-26 (`cdaac85`..`8e76fae`; 2,637 tests; canonical pipeline green; review fixed the dispatch-fence Critical). **PHASE 2 ENGINE COMPLETE.** `createJobEngine` lives in `@/lib/jobs/functions` (lint forbids it in the facade). Original: G9 = T2.11a–f (examples, facade, job definitions incl. ledger retry-once + warn event + charge, canonical mock pipeline test, determinism tests, feature-path tests). Reviewer: Opus.

### Lane B — API (`docs/plans/2026-10-18-phase-3-api.md`)
1. Review T1.9 (`c7db789`, already merged) two-stage; fix-forward cycle; remove its worktree. Open PDF residual-risk call: measure or refuse LZW/RunLength on non-image streams as a stopgap (ARCHITECTURE §10.3/§13, ROADMAP v1.1 item 12).
2. ~~T3.1 + T3.2~~ DONE and MERGED 2026-10-24 (with UI T4.2; merges `fea3787` + fixture fix `0031d99`). Was on branch `worktree-agent-a00f37891221e7c46` at `25d5706` (Tasks 10–17 + review fix; 1,639 tests; registry 119). **MERGE TOGETHER WITH the UI T4.2 branch** (the nonce CSP in `proxy.ts` needs the root layout to read `x-nonce`; prerendered pages `/`, `/_not-found`, `/dev/ui`, `/icon.svg` are otherwise blocked in production). Deferred Minors: proxy matcher exclusions are prefix matches; server actions have no own access re-check; `resetExample` not atomic; ARCHITECTURE §9.4 guards (Inngest keys on Vercel, LOG_PROMPTS prod warning) still open. Example actions live in `features/scenarios/examples.ts` + `app/actions/examples.ts` (`tryExampleAction` loads + extracts only until T3.3/G9).
3. (done) T3.2 = Tasks 12–17 (needs engine `prepareSeed` — exists; `ScenarioSettingsPatchSchema.strict()` + undefined-dropping merge per addendum; example actions `loadExample`/`tryExample`/`resetExamples`; R2 dashboard stats; `isSubject` on graph entities; skip repository methods Phase 1 already provides).
4. T3.3 RUNNING (Sonnet, worktree, 2026-10-26) = Tasks 18–29 — was: dispatch on Sonnet after G9 lands (needs the Phase 2 facade: world build + spec repair, run-group create/estimate incl. no-world form, `defaultRunEvents`, `exampleRunGroups`, `estimatePanelCost`, `buildChartTables`, the six job definitions + `createJobEngine`; R23 returns all chart tables + `citedPosts`; R15 estimate without worldId; `GET /api/runs/:id/agent-states`; panel `dryRun`; `GET /api/health?include=spend`).

### Lane C — UI (`docs/plans/2026-10-18-phase-4-ui.md`)
1. Finish T4.1 (through 4.1.17) → review → fix → merge (brings `E2E_PORT`, tokens, shell, chart kit, `/dev/ui`, `check:tokens`).
2. ~~T4.2~~ DONE and MERGED 2026-10-24 (dashboard, templates, wizard, seeds, layout nonce, not-found/error, T4.1 follow-ups). Running now (Sonnet, worktree): replace T4.2 contract stubs with the real T3.2 modules, then T4.3 scenario hub. Remaining after that: → T4.3 (scenario hub tabs) → T4.4 (live run page) → T4.5 (report page) → T4.6 (interview page) → T4.7 (settings, demo mode, "Try an example", remove fixtures).

### T1.10 (DONE 2026-10-24, merged `eab2a4f`)
Encrypted PDFs refused; stream dictionaries located structurally (`lib/ingest/parse/pdf-dict.ts`); LZW/RunLength refused on non-image streams; Readability bypassed (plain text via `html-scan.ts`) above `maxReadabilityElements` 12,000, `maxReadabilityNodes` 4,000, `maxReadabilityDepthSum` 15,000; `maxHtmlComments` 20,000. Accepted trade-off: large pages lose main-article extraction until v1.1 Worker isolation. **Phase 5 security review must include an adversarial pass on `pdf-dict.ts` and the `/Encrypt` check** (the T1.10 reviewer only covered HTML).

### After all lanes (Lane D)
- Phase 5 verification: `pnpm check`, e2e at 390/768/1280 × light/dark with screenshots, `security-reviewer` pass on ingest/API/gate, `code-reviewer` pass on the engine, performance sanity (default mock run < 60 s locally), per-folder coverage thresholds for `lib/db/**` and `lib/jobs/**`, live smoke test script `scripts/smoke-live.ts` (needs an Anthropic key; verifies `structuredOutputMode: "outputFormat"` on 5.5 models).
- Phase 6 harness: **DONE and MERGED 2026-10-25 (`6ae6872`)** — 9 `pws-*` agents, 6 skills (`/enhance` entry point; `deploy-vercel` manual-only), project hooks (prettier/eslint on edit, 800-line write guard, Stop typecheck ≤150 s), CI workflow, HARNESS.md, MEMORY.md, CODEMAPS (regenerate after lanes merge via `update-knowledge`), AgentShield A 97/100. Owner: enable GitHub Actions; restart Claude Code or open `/hooks` once to load hooks. Original scope: `.claude/agents/*` (pws-planner, pws-engine-engineer, pws-ui-engineer, pws-api-engineer, pws-test-engineer, pws-reviewer, pws-docs-keeper, pws-release-manager), `.claude/skills/*` (enhance, run-local, verify, deploy-vercel, new-scenario-template, update-knowledge), `.claude/settings.json` hooks (format/lint/typecheck on edit with repo-local tools; 800-line guard; Stop typecheck), `.github/workflows/ci.yml`, `docs/HARNESS.md`, `docs/CODEMAPS/*`, docs-keeper backlog from the addendum, then `/security-scan`.
- Phase 7: `/graphify` over the repo → `graphify-out/` (replace the stray early one), `docs/MEMORY.md`, `docs/HANDOFF.md`, `CHANGELOG.md`, README polish, DEPLOYMENT runbook check, final recap; `finishing-a-development-branch`.

---

## 5. Standing rules (do not relax)
- Specs win over plans; the addendum wins over the Phase 1 hand-off; code + docs on `main` are final authority. Docs-first for any behaviour change.
- TDD per sub-task; pathspec commits (`git commit -m "…" -- <paths>`) with the `PWS Build` identity; never `git add -A`; never commit `progress.md`, `task_plan.md`, `findings.md`, `graphify-out/`, `docs/plans/` from implementers (the coordinator commits plan/status docs).
- Gates: `pnpm lint && pnpm typecheck && pnpm test:coverage` before every commit; `pnpm build` at group end; e2e for UI/API groups.
- Two-stage review for every group; no open Important findings when a phase closes; rulings recorded in the addendum.
- Clean room: no code, assets, copy or UI from the reference project; it is named only in ADR-0014 and research folders.

## 6. Known caveats
- Session rate limits can stop agents mid-task (happened once); resume them with a message, or re-dispatch from this file.
- Windows long paths: use the Node `rmSync` fallback to delete worktree directories.
- Full test suite takes 3–4 min on this machine under load; `lib/db/client.test.ts` is slow (file-backed PGlite) and has a 300 s timeout.
- Deployment prerequisites for the owner (not needed until Phase 7): Vercel Pro project, Supabase project (pooler URL + session-pooler `DIRECT_URL`), Inngest account (Vercel Marketplace), Anthropic API key.
