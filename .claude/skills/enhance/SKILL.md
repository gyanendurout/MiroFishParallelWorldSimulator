---
name: enhance
description: Use when the owner gives a one-line enhancement, bug fix or change request for Parallel World Simulator (/enhance <requirement>). Runs the whole loop - plan, spec deltas, owner gate for scope changes, TDD implementation per lane in worktrees, review, fix, merge, docs, memory - and ends with a summary.
argument-hint: "<requirement in one or two sentences>"
---

# enhance - requirement to merged, documented change

You are the coordinator. Do not implement in this context except for trivial doc edits; dispatch the `pws-*` agents (Agent tool, `subagent_type` = agent name) and keep their reports short. Read `CLAUDE.md`, `docs/HARNESS.md` and `docs/plans/STATUS.md` first. `$ARGUMENTS` is the requirement.

## 0. Preflight

```bash
git status --short && git worktree list && git log --oneline -5
pnpm install --frozen-lockfile
pnpm lint && pnpm typecheck && pnpm test
```

If `main` is not green or the tree is dirty, stop and report; do not start on a broken base. Create the working branch from `main`: `git switch -c enh/<slug>`.

## 1. Plan

Dispatch `pws-planner` with `model: "sonnet"` for bug fixes and single-lane changes inside existing specs, and the default opus for new design decisions, cross-lane features or engine core (CLAUDE.md model routing is cost-sensitive: cheapest model that meets the bar). Brief it with: the requirement, "read docs/MEMORY.md and docs/CODEMAPS/README.md first", and the output format it defines. It writes `docs/plans/<date>-<slug>.md` and returns classification, SCOPE CHANGE flag, spec deltas, task table, open questions.

## 2. Owner gate (scope changes only)

- Classification bug fix / behaviour inside existing acceptance criteria / new capability within REQUIREMENTS: no gate; proceed.
- SCOPE CHANGE (REQUIREMENTS or DESIGN decisions, cost caps ADR-0024, security rules, clean-room, new external dependency or service, data deletion): stop and ask the owner with the planner's summary and options. Proceed only on an explicit answer in the conversation. Open questions from the planner go here too.

## 3. Docs first

Apply the spec deltas to the spec docs (`pws-docs-keeper`, or yourself for a few lines). Commit docs separately: `git -c user.name="PWS Build" -c user.email="build@parallel-world-simulator.local" commit -m "docs: <slug> spec delta" -- <paths>`.

## 4. Implement per lane (TDD)

For each task in the plan, in dependency order; tasks without dependencies and with disjoint folders run in parallel, each in its own worktree (`isolation: "worktree"`):

| Lane / folders               | Agent                 | Model                                              |
| ---------------------------- | --------------------- | -------------------------------------------------- |
| A engine/AI/templates        | `pws-engine-engineer` | opus for engine core, `model: "sonnet"` otherwise  |
| B db/jobs/ingest/API/scripts | `pws-api-engineer`    | sonnet (opus for job drivers, gate, parser guards) |
| C app/components/features    | `pws-ui-engineer`     | sonnet                                             |
| D tests/CI/harness           | `pws-test-engineer`   | sonnet                                             |

Brief each implementer with: plan file and task ids, spec sections, owned folders, the TDD and commit rules from its agent file, and "report in your agent's output format". Shared contracts (`lib/engine/schemas`, `lib/utils/api.ts`, `JobDriver`, `ChartSpec`) change docs first, then code, by one lane only.

## 5. Review

Per finished task group dispatch `pws-reviewer` (sonnet; `model: "opus"` for engine core) on the branch diff, with the task text. For changes touching `lib/ingest`, `app/api`, `proxy.ts`, `lib/config`, secrets, or `.claude/`, also dispatch `pws-security-reviewer`.
Fix cycle: send Critical and Important findings back to the same implementer (SendMessage to its id, or a new agent with the findings and branch). Repeat until the reviewer says READY (max 3 rounds; then escalate to the owner).

## 6. Merge and gates

```bash
git switch enh/<slug> && git merge --no-ff <lane-branch>      # per lane branch, in dependency order
pnpm lint && pnpm typecheck && pnpm test:coverage && pnpm build
pnpm test:e2e                                                  # UI or API changes
```

Use the `verify` skill for the full list. Never merge into `main` yourself unless the owner asked; leave `enh/<slug>` ready and report its HEAD. Remove finished worktrees: `git worktree remove --force <path>` (Windows long paths: `node -e "require('fs').rmSync('<path>',{recursive:true,force:true})"` then `git worktree prune`).

## 7. Docs, memory, codemaps

Dispatch `pws-docs-keeper`: sync spec docs with the final behaviour, run the `update-knowledge` skill (codemaps, graphify update, `docs/MEMORY.md`), and add a `CHANGELOG.md` line (create the file if it is missing). Append the outcome to `docs/plans/STATUS.md` (what changed, commit SHAs, test counts, deferred minors) and any binding ruling to the bottom of the cross-lane addendum. Commit docs by pathspec (never `docs/plans/` from implementers; the coordinator commits plan and status docs only when the owner expects it).

## 8. Summary to the owner

Requirement, classification, branch and HEAD, what changed per lane (files, tests added), gate results with counts, review verdicts, docs updated, deferred minors, anything the owner must decide or do.

## Failure and restart

Anything interrupted: `git status --short` and `git worktree list` in every worktree; commit finished coherent work by pathspec or discard; re-read the plan file and STATUS, continue from the first unchecked task. Never `git add -A`, never push, never skip a gate, never force a merge past a failing test.
