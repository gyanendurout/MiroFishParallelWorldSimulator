# ADR-0017: Numeric exposure layer for every agent; model calls only for active agents

## Status
Accepted, 2026-10-18 (extends ADR-0006)

## Context
Activity on real platforms is heavy-tailed — the most active 10% of users write about 80% of posts — so most agents mostly read. Calling the model for every agent every round is costly and lets stances drift. Hybrid designs (HiSim, GASim) drive only core agents with a model and update the rest numerically; GASim used about 1/400 of a full-model baseline's tokens at 10,000 agents (R4). At 50–300 agents the main gain is stability and measurability rather than cost (R4).

## Decision
Every round, every agent receives a deterministic exposure (a ranked top-8 Feed and Forum threads by hot score), and every exposed agent receives a Friedkin–Johnsen update with a bounded-confidence gate: social = Σ w_j·(s_j − prev) over the seen posts whose stance s_j lies within ε of prev; fj = (1 − λ)·(prev + β·social) + λ·baseline, with β = 0.3, ε = 0.6, w_j proportional to author influence × engagement, and λ the agent's stubbornness. Only LLM-active agents call the model, and their state is blended with the numeric value (ADR-0006). Running the same layer with no model calls produces the numeric-only baseline that every run group is compared with.

## Alternatives considered
| Option | Why not chosen |
|---|---|
| A model call for every agent every round | 10–400× more expensive at scale; drift; uncontrolled regimes |
| Random activation without a numeric layer | lurkers stay frozen and awareness is under-counted |

## Consequences
- Awareness and stance are measured from exposures, not narrated.
- Regimes (consensus, persistent disagreement, polarisation) can be steered through λ and ε.
- The numeric model simplifies persuasion; its parameters are documented, unit-tested and slated for calibration (ROADMAP §2).
- A $0 numeric-only baseline makes "what does the language layer add?" a standard audit item (REQUIREMENTS FR-REP-07).

## Links
- DESIGN §4.5, §14 #17
- ADR-0006, ADR-0016
- REQUIREMENTS FR-RUN-04, FR-RUN-05, FR-RUN-07, FR-REP-07; R4 §3, §5
