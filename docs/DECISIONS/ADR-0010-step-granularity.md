# ADR-0010: One job step per round phase and batch of ≤ 20 agents

## Status
Accepted, 2026-10-18

## Context
Every job step runs inside one function invocation, capped at 300 s. At N = 300 with many active agents, a whole round can exceed that cap; with one step per agent turn, step overhead and execution counts explode.

## Decision
Each replica runs `init`; then, for every round r, `round-{r}-events`, one or more `round-{r}-batch-{b}` steps (≤ 20 LLM-active agents, ≤ 25 model calls, ≤ 16 concurrent calls) and `round-{r}-settle` (numeric updates and metrics for all agents); `round-{r}-narratives` every 4 rounds and at the end; then `finalize`. Planned work per step is ≤ 120 s. Each step reads its inputs from the database and upserts its results keyed by (run, round, batch). Cost-cap and cancel checks run at every step boundary.

## Alternatives considered
| Option | Why not chosen |
|---|---|
| One step per round | exceeds the cap at N = 300; coarse retries |
| One step per agent turn | thousands of steps per run, plan limits and overhead |

## Consequences
- Steps fit the 300 s cap with headroom and allow fine-grained retry and resume.
- About 70 steps per default replica count against the job plan (REQUIREMENTS NFR-22).
- Steps inside a run are sequential on the free plan, so a replica's wall-clock time is the sum of its steps; replicas run in parallel.

## Links
- DESIGN §3, §3.1, §14 #10
- ADR-0002
- REQUIREMENTS FR-COST-06, NFR-02, NFR-08
