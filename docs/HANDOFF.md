# Parallel World Simulator: owner and team handoff

Status: v0.1.0, 2026-10-28. All build lanes are merged on `main` and verified (see section 6). This file is the short version; the specs listed in section 7 are the source of truth.

## 1. What the app does

A team member asks a question ("How will the pickleball community react to our new paddle at $219?"), adds seed material (pasted text, uploaded PDF/DOCX/HTML/Markdown/text, or URLs), and PWS:

1. extracts entities, relations and facts from the seeds;
2. builds a population of persona agents (segments, named actors, communities) and a follow graph;
3. runs a multi-round social simulation on a simulated Feed and Forum, with scheduled events and replicas per variant;
4. writes a cited decision-memo report (verdict, evidence grade, predictions, risks, recommendations, charts);
5. lets you interview single agents and run panels (free text mapped to scales, Van Westendorp PSM, Gabor-Granger, MaxDiff-lite);
6. compares variants (price, message, timing).

Results are simulated evidence, labelled as such; synthetic evidence never grades above "conditional go".

## 2. Run it locally (zero setup, no accounts)

```bash
pnpm install        # Node >=22.12 <25, pnpm 9
pnpm dev            # http://localhost:3000
```

With no `.env` the app uses an embedded PGlite database in `./.data/pglite`, the mock AI provider and the inline job driver. Open the dashboard and use "Try an example" or "Load examples". `http://localhost:3000/api/health` shows the active drivers. Reset the local database with `pnpm db:reset` (stop `pnpm dev` first). For real models set `ANTHROPIC_API_KEY` (and a low `MAX_REPLICA_COST_USD`) in `.env.local`; for Inngest locally use `pnpm inngest:dev` plus `pnpm dev:inngest`.

Gates before any change lands: `pnpm check` (lint, typecheck, coverage with the 80% gate on `lib/**`, build) and `pnpm test:e2e` for UI/API work. Run e2e with `CI=1` so a single worker is used.

## 3. Deploy

Follow `docs/DEPLOYMENT.md` (topology, environment table, first deploy, preview policy, rollback, monitoring, smoke test, troubleshooting). Nothing in the repository deploys by itself. `main` was first pushed to GitHub on 2026-12-25 at the owner's request; sessions push only when the owner asks.

## 4. Owner actions checklist

- [ ] Vercel **Pro** team and project (Hobby is not suitable: 300 s function cap, non-commercial).
- [ ] Supabase project (Pro recommended): copy the transaction pooler string to `DATABASE_URL` and the session pooler string to `DIRECT_URL`.
- [ ] Inngest through the Vercel Marketplace (sets `INNGEST_EVENT_KEY` and `INNGEST_SIGNING_KEY`); set `JOB_DRIVER=inngest`.
- [ ] `ANTHROPIC_API_KEY` from a workspace with a monthly spend limit; set `AI_PROVIDER=anthropic` explicitly.
- [ ] Confirm the caps of ADR-0024: `MAX_REPLICA_COST_USD` 2.00, `MAX_RUN_GROUP_COST_USD` 10.00, `MAX_CONCURRENT_RUNS` 3.
- [ ] Protect the deployment: Vercel Deployment Protection and/or `ACCESS_CODE` of at least 12 random characters shared out of band (the app refuses a shorter code).
- [ ] Enable GitHub Actions on the repository (`.github/workflows/ci.yml` needs no secrets).
- [ ] Restart Claude Code, or open `/hooks` once, so the project hooks in `.claude/settings.json` load.
- [ ] Delete the stale worktree folders under `.claude/worktrees/` (agent-a95f9e..., agent-af1c36..., agent-acd31a...; on Windows use the Node `rmSync` fallback in `docs/HARNESS.md` section 8).
- [ ] Remove the commented `# USE_FIXTURES=1` line from `.env.example` (the flag no longer exists; the build agent lacked permission to edit that file).
- [ ] After the first production deploy run the smoke test in `docs/DEPLOYMENT.md` section 9 and add Vercel Firewall rate-limit rules (section 12).

## 5. Requesting enhancements

In Claude Code, in this repository:

```
/enhance <one-line requirement>
```

The loop plans, applies spec deltas first, implements test-first per lane, reviews, merges to a branch `enh/<slug>`, updates docs and memory, and stops to ask you only for scope changes. Merging to `main` and pushing stay your decisions. Details: `docs/HARNESS.md`.

## 6. Verified state at handoff

`pnpm check` green: 2,808 tests in 291 files, lib coverage 97.6 / 88.0 / 97.1 / 98.6 (statements / branches / functions / lines), build OK. E2E (mock mode, `CI=1`, one worker): 66 passed, 2 runtime-guard skips. Security review: no critical or high findings open. AgentShield configuration scan: A (97/100).

### Known limits and leftovers

- Quota panels resolve to an `agents` selection (the engine and wire `PanelSelection` shapes differ and are mapped in the command).
- Double-clicking "Try an example" can create a duplicate world and run group.
- Thread view caps at 500 posts.
- PDF parsing: LZW and RunLength filters remain a residual risk; full isolation (Worker threads) is ROADMAP v1.1.
- Mock runs use 1 replica and produce no forum posts; the zero-setup demo runs a real quick run on one inline worker.
- At 390 px width the run log bar can overlap the Replica select.
- Synthetic (mock) evidence is capped at the "conditional go" verdict.
- Seed text is English-first; names made only of non-Latin characters are dropped (ROADMAP: multi-language).
- Uploads are capped at 4 MB (Vercel body limit); larger files need pasted text.

## 7. Where things live

| Need | Read |
|---|---|
| Scope, decisions | `docs/design/DESIGN.md`, `docs/DECISIONS/` (ADRs), `docs/REQUIREMENTS.md` |
| Architecture, jobs, security, failure modes | `docs/ARCHITECTURE.md` |
| Tables and state machines | `docs/DATA_MODEL.md` |
| Routes and error codes | `docs/API.md` |
| Simulation algorithms and prompts | `docs/ENGINE.md` |
| Visual system and charts | `docs/UI_DESIGN_SYSTEM.md` |
| Folder layout, conventions, tests | `docs/FOLDER_STRUCTURE.md`, `docs/CONVENTIONS.md`, `docs/TESTING.md` |
| Deploy and operate | `docs/DEPLOYMENT.md` |
| Where code is | `docs/CODEMAPS/` (regenerate with `node scripts/codemaps.mjs`) |
| Durable notes for future sessions | `docs/MEMORY.md` |
| Harness (agents, skills, hooks) | `docs/HARNESS.md` |
| Plans, status, cross-lane rulings | `docs/plans/` |
| Future work | `docs/ROADMAP.md` |
| Release history | `CHANGELOG.md` |
