# ADR-0024: Run presets (quick / standard / thorough) with per-replica and per-group cost caps

- Status: Accepted, 2026-10-18
- Links: DESIGN.md s4.5, API.md (run-groups), ENGINE.md (tunables)

## Context
Research recommends 150 agents, 5 replicas and 20 rounds for robust readouts, while the
owner's default expectation is a sub-10-minute, sub-dollar run. One default cannot serve both.

## Decision
Three presets: `quick` (40 agents, 1 replica, 8 rounds uniform-12h), `standard` (80 agents,
3 replicas, 16-round launch-week; default) and `thorough` (150 agents, 5 replicas, 20-round
launch-week-extended). Custom schedules allowed (1-30 rounds, 1-48 simulated hours each).
Spend is bounded by `MAX_REPLICA_COST_USD` (2.00) and `MAX_RUN_GROUP_COST_USD` (10.00),
`MAX_CONCURRENT_RUNS` (3, counting replicas), plus seed-text (300,000 chars), entity (2,000)
and file (4 MB) caps.

## Alternatives considered
- Single default of 150/5/20 (rejected: slower and costlier for everyday use).
- No caps (rejected: open URL with no auth could burn credits).

## Consequences
Everyday runs stay cheap and fast; thorough runs are one click away; every cap is an env
variable documented in DEPLOYMENT.md and shown in Settings.
