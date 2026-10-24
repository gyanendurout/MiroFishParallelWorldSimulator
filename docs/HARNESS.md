# Claude Code harness

Status: v1.0 (2026-10-25). Lane D. The harness lets a one-line requirement become a planned, test-driven, reviewed, documented change with no hand-holding. It is project-scoped and committed: agents, skills, hooks and permissions live in `.claude/`; hook code in `scripts/hooks/`; CI in `.github/workflows/ci.yml`.

## 1. How to request an enhancement

```
/enhance Add a "net sentiment by segment" chart to the report's results section
```

The `enhance` skill is the only entry point you need. Write-side commands (commit, switch, merge, worktree remove) are not pre-allowed, so Claude Code prompts for them unless you add them to your own `.claude/settings.local.json`. The loop itself needs no input except that it stops and asks you only when the planner flags a scope change (REQUIREMENTS or DESIGN decisions, cost caps in ADR-0024, security rules, a new external service, deleting data) or after three failed review rounds. Everything else runs unattended and ends with a summary. It leaves the result on a branch `enh/<slug>`; merging into `main` and pushing stay your decisions.

## 2. End-to-end flow

```mermaid
flowchart TD
  U["/enhance requirement"] --> P0[Preflight: clean tree, gates green]
  P0 --> PL["pws-planner (opus): spec deltas + TDD plan in docs/plans"]
  PL --> G{Scope change?}
  G -- yes --> O[Owner decides]
  G -- no --> D
  O --> D[Docs first: apply spec deltas]
  D --> I["Implement per lane in worktrees (TDD)"]
  I --> A[pws-engine-engineer]
  I --> B[pws-api-engineer]
  I --> C[pws-ui-engineer]
  I --> T[pws-test-engineer]
  A & B & C & T --> R["pws-reviewer: spec then quality (+ pws-security-reviewer when needed)"]
  R -- findings --> F[Fix cycle, same implementer]
  F --> R
  R -- READY --> M["Merge into enh/slug, gates: lint, typecheck, coverage, build, e2e"]
  M --> K["pws-docs-keeper: specs, codemaps, graphify, MEMORY.md, STATUS, changelog"]
  K --> S[Summary to owner]
  H["Hooks on every edit: prettier + eslint, 800-line guard, typecheck on Stop"] -.-> I
```

## 3. Agents (`.claude/agents/`)

| Agent | Model | Tools | Use for |
|---|---|---|---|
| `pws-planner` | opus default; `sonnet` for bug fixes and single-lane changes | Read, Grep, Glob, Write, Edit | Requirement to spec deltas plus task plan (`docs/plans/`), scope-change flag |
| `pws-engine-engineer` | opus (engine core); coordinator dispatches `sonnet` for routine modules | + Bash | Lane A: `lib/engine`, `lib/ai`, `lib/templates` |
| `pws-api-engineer` | sonnet | + Bash | Lane B: `lib/db`, `lib/jobs`, `lib/ingest`, `app/api`, `proxy.ts`, `scripts` |
| `pws-ui-engineer` | sonnet | + Bash, Skill | Lane C: `app`, `components`, `features`; loads ui-ux-pro-max, dataviz, frontend-design first |
| `pws-test-engineer` | sonnet | + Bash | Lane D: tests, fixtures, coverage gaps, flaky triage |
| `pws-reviewer` | sonnet (opus for engine core on request) | Read, Grep, Glob, Bash (read-only use) | Two-stage review: spec compliance, then quality |
| `pws-security-reviewer` | opus | Read, Grep, Glob, Bash (read-only use) | Ingest, API, gate and CSP, secrets, cost caps, harness |
| `pws-docs-keeper` | sonnet | + Write, Edit, Bash | Docs, codemaps, STATUS, MEMORY, addendum backlog |
| `pws-release-manager` | sonnet | + Bash, Edit, Write | Gates, changelog, deploy checklist; never deploys unasked |

Every implementer agent states: scope (owned folders), must-read docs, rules (TDD, pathspec commits with the `PWS Build` identity, no `git add -A`, no attribution trailers, no pushes, gates), and an output format.

## 4. Skills (`.claude/skills/`)

| Skill | Purpose |
|---|---|
| `enhance` | The coordinator loop of section 2 |
| `run-local` | Zero-setup (PGlite, mock, inline) and full-fidelity (Supabase dev, Inngest Dev Server, real key) modes |
| `verify` | All gates, e2e, coverage, token check, flaky-test guidance |
| `deploy-vercel` | DEPLOYMENT.md runbook as steps, env table, smoke test; manual invocation only; never without owner confirmation |
| `new-scenario-template` | Add a scenario or report template, question bank entry or example, with tests |
| `update-knowledge` | Regenerate `docs/CODEMAPS`, `/graphify --update`, refresh `docs/MEMORY.md` |

## 5. Hooks and permissions (`.claude/settings.json`)

| Event | Matcher | Script | Behaviour |
|---|---|---|---|
| PostToolUse | `Write\|Edit` | `scripts/hooks/on-edit.mjs` | Runs the repo's own prettier then eslint on the edited `.ts/.tsx/.mjs/.css/.md` file. Skips `docs/plans/**`, `research_notes/**`, `reports/**`, `.claude/worktrees/**`. Lint findings are returned as context; always exit 0 |
| PreToolUse | `Write` | `scripts/hooks/guard-size.mjs` | Denies a Write that would create a `.ts/.tsx` file over 800 lines under `lib`, `app`, `components`, `features`. Fails open on malformed input |
| Stop | all | `scripts/hooks/stop-typecheck.mjs` | If TypeScript files changed (`git status`), runs `pnpm typecheck` with a 150 s timeout implemented in Node (kills the process tree on Windows) and reports the result as a message. Never blocks the stop, so it cannot loop |

Hooks run only local code (`node_modules` binaries, `git`, `pnpm`), never remote one-off execution. Permissions allow the repo's pnpm scripts (lint, typecheck, test, build, check, format:check, db:generate, db:migrate, frozen install) and read-only git; they deny `git push`, `git reset --hard`, `git clean`, `git add -A`/`.`, `rm -rf` and the Read tool on `.env*` files (shell reads are not blocked; agents are told never to print env values). `pnpm db:migrate` is not pre-allowed because it acts on whatever `DATABASE_URL` is set. No network access is granted. Hook tests: `scripts/hooks/hooks.test.ts`. Harness validation: `node scripts/check-harness.mjs` (frontmatter, routing, hook safety), also run by `pnpm test`.

## 6. Model routing (CLAUDE.md, cost-sensitive)

- Opus: new design decisions and cross-lane planning (the planner agent defaults to it; the coordinator overrides to Sonnet for small changes), engine core (round engine, report engine, facade), security review, new design decisions.
- Sonnet: coordinator, UI, API routes and repositories, routine engine modules (prompts, templates, schemas), tests, docs, harness, and all reviews except engine core.
- `check-harness.mjs` fails if an agent's model drifts from this table.

## 7. How state is kept

| Store | What | Who writes |
|---|---|---|
| `docs/plans/STATUS.md` | Snapshot: done, in flight, next, resume procedure | Coordinator (`enhance` step 7) |
| `docs/plans/*cross-lane-addendum.md` | Binding rulings between lanes, newest at the bottom; docs-keeper backlog | Coordinator, docs-keeper |
| `docs/DECISIONS/ADR-*.md` | Accepted design decisions | Planner proposes, docs-keeper writes new ADRs only |
| `docs/MEMORY.md` | Short durable notes: conventions, gotchas, routing | `update-knowledge` |
| `docs/CODEMAPS/*.md` | Where code is; generated lists plus hand-written data flow | `node scripts/codemaps.mjs`, docs-keeper |
| `graphify-out/` | Knowledge graph of the repo (never committed with feature commits) | `/graphify --update` |
| `CHANGELOG.md` | User-visible changes | docs-keeper, release manager |
| git history | Conventional commits by pathspec | implementers |

## 8. Failure and restart

1. Session or rate-limit interruption: `git status --short`, `git worktree list`, and `git log --oneline -5` in the main checkout and every worktree.
2. Uncommitted work: if a coherent sub-task with green tests, commit it by pathspec; otherwise save it as a WIP commit (not a bare stash) or discard it.
3. Re-read the plan file in `docs/plans/` and `docs/plans/STATUS.md`; continue from the first unfinished task. Re-run `pnpm install --frozen-lockfile` in fresh worktrees.
4. A task failing review three times, a red base branch, or a spec gap: stop and report to the owner with the finding and a proposed resolution; do not guess.
5. A hook misbehaving: hooks cannot block or fail edits by design; to disable temporarily use `/hooks` or remove the entry locally in `.claude/settings.local.json` (gitignored).
6. Worktree deletion on Windows ("Filename too long"): `node -e "require('fs').rmSync('<path>',{recursive:true,force:true})"` then `git worktree prune`.

## 9. Maintaining the harness

Changes to `.claude/**`, hooks or permissions are Lane D changes: run `node scripts/check-harness.mjs`, `pnpm exec vitest run scripts/`, and the `security-scan` skill (owner rule), then commit with `chore(harness): ...`. CI (`.github/workflows/ci.yml`) runs lint, typecheck, token check, coverage (80% gate on `lib`), build and Playwright chromium in mock mode and uploads coverage and the Playwright report. It needs no secrets; the owner must enable GitHub Actions on the repository.
