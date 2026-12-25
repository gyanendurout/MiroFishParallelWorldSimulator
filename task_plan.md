# Task Plan — Parallel World Simulator (working name: TBD)

## Goal
Build an original, Vercel-deployable web app where a team enters a topic/question plus seed material,
and the app builds a "parallel world" of AI persona agents, runs a multi-round social simulation,
and produces a cited report (plus agent interviews and variant/what-if comparisons).
No MiroFish name, logo, code, or interface. Fully harness-engineered (agents/skills/docs) so future
enhancements are done by the harness from a one-line requirement.

## Model strategy (user mandate)
- Fable 5.1 (this session): research coordination, design, architecture, specs, plans, harness design, critical review.
- Opus 5.5 subagents: engine/orchestration implementation, synthesis.
- Sonnet 5.5 subagents: research, UI, tests, docs, mechanical work.

## Phases
| # | Phase | Status | Output |
|---|-------|--------|--------|
| 0 | Context + token-worth check | complete | this file |
| 1 | Deep research (5 researchers + report writer) | in_progress | research_notes/, reports/ |
| 2 | Understanding lock + key decisions (AskUserQuestion) | complete | decisions in findings.md |
| 3 | Design approaches + design doc + decision log | complete (approved) | docs/design/DESIGN.md |
| 4 | Specs (requirements, architecture, data model, API, engine, UI, folder structure) + implementation plan | complete | docs/*.md, docs/plans/*.md |
| 5 | Scaffold (Next.js, deps, DB, config, CI) | complete (all gates green; committed) | repo skeleton, build green |
| 6 | Implementation via subagents (TDD + review per task) | in_progress — see docs/plans/STATUS.md (Phase 1 done+reviewed; Phase 2 G1-G2 done, G3 partial; T3.1, T4.1, T1.9 in worktrees) | code + tests |
| 7 | Verification (unit, integration, e2e w/ mock LLM, prod build) | pending | green suite |
| 8 | Harness ecosystem (CLAUDE.md, AGENTS.md, .claude/agents, skills, hooks) + security-scan | pending | .claude/*, docs/HARNESS.md |
| 9 | Knowledge map (graphify, memory), deployment + handoff docs | pending | graphify-out/, docs/DEPLOYMENT.md |
| 10 | Final verification + recap | pending | summary to user |

## Key constraints
- Deployable to Vercel (serverless limits -> durable, checkpointed simulation runs).
- Original UI; zero MiroFish references.
- Docs must be sufficient for future agents to work WITHOUT re-reading code.
- Follow user global rules: TDD, code review per change, security review for input handling, no secrets in code.

## Errors Encountered
| Error | Attempt | Resolution |
|-------|---------|------------|
| bash heredoc with many non-ASCII chars (≤ → λ Σ) failed: unexpected EOF matching quote | 1 | write scripts via Write tool, run `python -I file.py` |

## Resume
Read docs/plans/STATUS.md first; it has the in-flight branches, the resume procedure and the ordered next steps per lane.
