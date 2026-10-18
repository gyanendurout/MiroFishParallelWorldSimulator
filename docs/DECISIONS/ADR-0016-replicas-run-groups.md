# ADR-0016: Replicas (ensembles) as a first-class run-group concept

## Status
Accepted, 2026-10-18

## Context
Single runs of LLM social simulations are under-dispersed and not reproducible, yet most published simulations report one run; the best-validated use, ranking treatments, needs an estimate of noise (R4). The reference project ran one simulation per configuration and showed large run-to-run variance (R1).

## Decision
A run group executes R replicas (default 3, range 1–7) over the same world and events, with seeds base + i. Metrics are reported as the median across replicas with a 10–90% band. Variants of one world share the base seed, so replicas are paired, and comparisons report relative lift with bands. The replica count is a UI slider with a live cost estimate. Each run group is also compared with its numeric-only baseline (ADR-0017).

## Alternatives considered
| Option | Why not chosen |
|---|---|
| A single run per variant | false precision; no way to separate signal from noise |
| Many replicas by default (5–20) | cost and time; up to 7 are available when a decision needs them |

## Consequences
- Honest uncertainty, and paired comparisons that resist noise.
- Cost scales with R; with 3 replicas the band is coarse (close to min–max), which the UI and reports state.
- Aggregation must handle partial groups and always report n.

## Links
- DESIGN §4.5b, §14 #16
- ADR-0017
- REQUIREMENTS FR-REP-01…07, FR-CMP-02; R4 §6–7
