# Project memory

Short, durable notes for future sessions. Keep under about 150 lines; edit in place and delete what stops being true. No secrets. Maintained by the `update-knowledge` skill. Last refreshed: 2026-10-25 (harness work).

## Where truth lives
- `CLAUDE.md` (rules), `docs/design/DESIGN.md` > `DATA_MODEL` / `API` / `ENGINE` / `UI_DESIGN_SYSTEM` > `docs/plans/`. Fix the doc first, then the code.
- `docs/plans/STATUS.md` (state and resume procedure), cross-lane addendum (binding rulings, newest at the bottom), `docs/DECISIONS/` (ADRs), `docs/CODEMAPS/` (where code is), `docs/HARNESS.md` (how to run enhancements).

## Conventions that bite
- TDD; Zod at every boundary; only `AppError` classes; logger only via `lib/utils/logger.ts`; `process.env` only in `lib/config/**`.
- Layering is lint-enforced: components never import features; features never import each other; `app/` uses the engine only through `@/lib/engine`.
- All randomness through seeded streams `(seed, purpose, round, agentIndex)`; mock mode must be byte-identical and resume must equal uninterrupted.
- Commits: explicit pathspec, `PWS Build` identity, no attribution trailers, no `git add -A`, no pushes from build sessions; never commit `progress.md`, `task_plan.md`, `findings.md`, `graphify-out/`, and implementers never commit `docs/plans/`.
- Next.js here is a newer major with breaking changes: read `node_modules/next/dist/docs/` before writing Next code.

## Gotchas
- Windows: long worktree paths need the Node `rmSync` fallback to delete; Git Bash for all commands; PGlite lock errors mean a second process owns `.data/pglite`.
- Full test suite takes 3 to 4 minutes under load; `lib/db/client.test.ts` is slow on purpose (300 s timeout).
- Inngest surfaces failures as `StepError`, inline passes the original error: cancellation must be a returned value, not an exception.
- Every new repository method must be added to the repository registry test.
- Local PGlite directories older than a schema change need `pnpm db:reset`.
- `lib/jobs/functions` has no job definitions until T2.11; T3.3 routes and UI stub actions are pending (see codemaps).
- Prompt changes need snapshot updates and a `PROMPT_VERSION` bump.

## Model routing (owner preference, cost-sensitive)
Opus: planning, engine core (round engine, report engine, facade), security review, new design decisions. Sonnet: coordinator, UI, API routes, routine engine modules, tests, docs, harness, and all other reviews.

## Harness (Phase 6)
- Entry point: `/enhance <requirement>`. Agents `pws-*` in `.claude/agents`, skills in `.claude/skills`, hooks in `.claude/settings.json` backed by `scripts/hooks/*.mjs` (format+lint on edit, 800-line guard on Write, typecheck on Stop; hooks never block or fail an edit).
- Validate the harness with `node scripts/check-harness.mjs` (also run by vitest). Regenerate codemaps with `node scripts/codemaps.mjs`.
- CI is `.github/workflows/ci.yml` (mock mode, no secrets).
