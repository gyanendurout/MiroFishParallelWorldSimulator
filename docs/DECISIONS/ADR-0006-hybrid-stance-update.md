# ADR-0006: Hybrid stance — model self-report blended with bounded-confidence smoothing

## Status
Accepted, 2026-10-18 (extended by ADR-0017)

## Context
Agents driven only by a language model drift toward the model's own prior: in one ten-agent study opinions moved toward the scientifically accurate position even with no interaction (Chuang et al., cited in the research report), and prompt-only contrarian roles are weak (R4). PWS reports stance and intent trajectories as headline metrics, so they must be measurable, stable and controllable.

## Decision
Each agent carries numeric state: awareness, sentiment in [−1, 1] and intent in [0, 1]. After an LLM-active agent's turn, the model's self-reported state is blended with the numeric social update: next = clamp(α·model + (1 − α)·numeric), with α = 0.6. Awareness is monotone non-decreasing once an agent is exposed. Both the model value and the numeric value are stored for diagnostics.

## Alternatives considered
| Option | Why not chosen |
|---|---|
| Model-only stance (self-report each turn) | drifts to model priors; noisy; regimes cannot be controlled |
| Numeric-only stance (no model reading content) | cannot react to what posts say; kept as the comparison baseline (ADR-0017) |

## Consequences
- Trajectories are smooth and interpretable; α, β and ε are explicit, documented, unit-tested parameters.
- Results depend on those parameters; defaults come from the literature and must be tuned through calibration (ROADMAP §2).
- Storing both values per update makes drift visible in the audit data.

## Links
- DESIGN §4.5 step 5, §14 #6
- ADR-0017
- REQUIREMENTS FR-RUN-07; R4 §3
