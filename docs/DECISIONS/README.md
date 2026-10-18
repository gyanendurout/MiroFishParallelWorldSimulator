# Architecture Decision Records

Decisions behind Parallel World Simulator (PWS), one file per decision, mirroring DESIGN §14 (decisions 1–22). An ADR is never edited to change its decision; a new ADR supersedes it.
Research labels: R1–R5 are the research notes in `research_notes/`, digested in `findings.md` (R1 and R2 study the reference project, which is named only in ADR-0014; R3 platform and stack; R4 LLM social-simulation methods; R5 market-research methods and the paddle market). The synthesis is `reports/Parallel world simulator build research.md`.

| ADR | Decision | Status | Related |
|---|---|---|---|
| [ADR-0001](ADR-0001-nextjs-monolith-typescript.md) | Next.js App Router monolith in strict TypeScript | Accepted, 2026-10-18 | 0002, 0005, 0019 |
| [ADR-0002](ADR-0002-inngest-job-driver.md) | Inngest as the durable job driver over plain engine functions | Accepted, 2026-10-18 | 0010, 0012, 0015 |
| [ADR-0003](ADR-0003-supabase-postgres-drizzle.md) | Supabase Postgres with Drizzle; knowledge graph stored relationally | Accepted, 2026-10-18 | 0019, 0021 |
| [ADR-0004](ADR-0004-ai-sdk-provider-registry.md) | AI SDK provider registry, Claude models by default, deterministic mock | Accepted, 2026-10-18 | 0012, 0019 |
| [ADR-0005](ADR-0005-own-typescript-engine.md) | Own TypeScript simulation engine informed by the literature | Accepted, 2026-10-18 | 0006, 0007, 0016, 0017 |
| [ADR-0006](ADR-0006-hybrid-stance-update.md) | Hybrid stance: model self-report blended with bounded-confidence smoothing | Accepted, 2026-10-18 (extended by 0017) | 0017 |
| [ADR-0007](ADR-0007-attributes-first-personas.md) | Attributes-first persona sampling | Accepted, 2026-10-18 | 0005 |
| [ADR-0008](ADR-0008-polling-live-views.md) | Polling (2–3 s) for live views | Accepted, 2026-10-18 | — |
| [ADR-0009](ADR-0009-no-auth-access-code.md) | No authentication; optional access-code gate | Accepted, 2026-10-18 | — |
| [ADR-0010](ADR-0010-step-granularity.md) | One job step per round phase and batch of ≤ 20 agents | Accepted, 2026-10-18 | 0002 |
| [ADR-0011](ADR-0011-sectioned-reports-citations.md) | Section-wise reports from an evidence pack with citation validation | Accepted, 2026-10-18 | 0020 |
| [ADR-0012](ADR-0012-zero-infra-test-stack.md) | Zero-infrastructure tests: PGlite, mock provider, inline driver | Accepted, 2026-10-18 | 0004, 0021, 0022 |
| [ADR-0013](ADR-0013-editorial-research-lab-ui.md) | Editorial research-lab UI direction | Accepted, 2026-10-18 | 0014 |
| [ADR-0014](ADR-0014-clean-room-build.md) | Clean-room build: nothing reused from the AGPL-3.0 reference project | Accepted, 2026-10-18 | 0005, 0013 |
| [ADR-0015](ADR-0015-keep-inngest-over-workflows.md) | Keep Inngest although Vercel Workflows is generally available | Accepted, 2026-10-18 | 0002 |
| [ADR-0016](ADR-0016-replicas-run-groups.md) | Replicas (ensembles) as a first-class run-group concept | Accepted, 2026-10-18 | 0017 |
| [ADR-0017](ADR-0017-numeric-exposure-layer.md) | Numeric exposure layer for every agent; model calls only for active agents | Accepted, 2026-10-18 | 0006, 0016 |
| [ADR-0018](ADR-0018-free-text-first-panels.md) | Free-text-first panel answers mapped to scales | Accepted, 2026-10-18 | — |
| [ADR-0019](ADR-0019-pinned-stack-versions.md) | Pin stable stack versions | Accepted, 2026-10-18 | 0001, 0003, 0004 |
| [ADR-0020](ADR-0020-decision-memo-report.md) | Decision-memo report with verdict, evidence grade, risk framing and audit panel | Accepted, 2026-10-18 | 0011 |
| [ADR-0021](ADR-0021-pglite-local-driver.md) | PGlite as the zero-setup local and test database driver | Accepted, 2026-10-18 | 0003, 0012 |
| [ADR-0022](ADR-0022-colocated-unit-tests.md) | Unit tests colocated; integration and e2e tests under `tests/` | Accepted, 2026-10-18 | 0012 |
| [ADR-0023](ADR-0023-verdict-enum-evidence-grades.md) | Four-value verdict enum with E1-E5 evidence grades; synthetic-only reports capped at conditional go | Accepted, 2026-10-18 | 0011, 0020 |
| [ADR-0024](ADR-0024-run-presets-and-cost-caps.md) | Run presets quick/standard/thorough with per-replica and per-group cost caps | Accepted, 2026-10-18 | 0016 |
| [ADR-0025](ADR-0025-world-versioning.md) | Worlds are versioned; rebuilding after runs creates a copy; paired seeds across variants | Accepted, 2026-10-18 | 0007, 0016 |

## Format
- **Status** — Proposed · Accepted (date) · Deprecated · Superseded by ADR-xxxx.
- **Context** — the forces and facts that led to the decision.
- **Decision** — what PWS does, stated so that it can be checked.
- **Alternatives considered** — the options and why they lost.
- **Consequences** — positive and negative effects, including follow-ups.
- **Links** — DESIGN sections, requirement ids, research notes, related ADRs.

## Adding an ADR
1. Copy the template below to `ADR-NNNN-<slug>.md` using the next free number.
2. Add a row to the index above and, when it changes the design, a row to DESIGN §14, in the same commit.
3. Never reuse a number; supersede instead of rewriting, and mark the old ADR "Superseded by ADR-NNNN".

```markdown
# ADR-NNNN: <decision in a few words>

## Status
Proposed

## Context

## Decision

## Alternatives considered
| Option | Why not chosen |
|---|---|

## Consequences

## Links
```
