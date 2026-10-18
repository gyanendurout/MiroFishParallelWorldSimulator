# ADR-0005: Own TypeScript simulation engine informed by the literature

## Status
Accepted, 2026-10-18

## Context
The simulation must be cheap, controllable and measurable: ranked feeds, activity tiers, scheduled events that actually reach agents, numeric opinion state, per-round metrics and seeded reproducibility. Published platform simulators such as OASIS (CAMEL-AI, Apache-2.0) are written in Python, keep state in per-run SQLite, make one model decision per woken agent and expose few recommender controls (R1, R4). The reference project wraps such an engine and leaves many of its own generated controls unread (R1).

## Decision
Implement the engine in `lib/engine/**` as pure TypeScript domain logic plus repositories — knowledge, population, agents, social-graph, rounds, metrics, narratives, report and interview — with a seeded random-number generator in `random.ts`. The mechanisms follow the literature (R4): attributes-first personas (ADR-0007), a seeded follow graph, a ranked top-8 feed, a Reddit-style hot score for the forum, heavy-tailed activity tiers, a hybrid opinion update (ADR-0006, ADR-0017) and replicas (ADR-0016). The engine imports neither Next.js nor Inngest.

## Alternatives considered
| Option | Why not chosen |
|---|---|
| Embed OASIS as a Python sidecar | a second runtime and deployment; its process lifecycle does not fit Vercel steps; limited control of ranking and activation |
| Reuse the reference project's pipeline | excluded by the clean-room rule (ADR-0014) and weakened by its unwired controls |

## Consequences
- Every mechanism can be unit-tested (hand-computed cases, seeded determinism) and tuned.
- Cost is controlled per call, per batch and per run.
- PWS carries the engine's maintenance and its validation burden, mitigated by replicas, the numeric-only baseline, evidence grades and the calibration roadmap.

## Links
- DESIGN §2.1, §4, §14 #5
- ADR-0006, ADR-0007, ADR-0010, ADR-0016, ADR-0017
- `ENGINE.md`; REQUIREMENTS §4.4–4.7
