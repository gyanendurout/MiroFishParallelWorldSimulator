# ADR-0018: Free-text-first panel answers mapped to scales

## Status
Accepted, 2026-10-18

## Context
Asking a model for numeric Likert answers directly produces unrealistically peaked distributions. Eliciting free text and mapping it to the scale by semantic similarity reached 90% of human test-retest reliability, with KS similarity above 0.85, across 57 surveys and 9,300 human responses (Maier et al., arXiv 2510.08338; several authors work for a synthetic-panel vendor) (R4, R5).

## Decision
Panel agents always answer in free text first; an analyst-model pass then maps each answer to the question's scale or price, and numeric answers are validated in code (for example the Van Westendorp order). Both the text and the mapped value are stored and shown. Interviews and panels are silent: answers never change an agent's stored state or memory. Embeddings-based mapping is a roadmap item.

## Alternatives considered
| Option | Why not chosen |
|---|---|
| Direct numeric answers | unrealistic distributions |
| Embeddings-based mapping in the MVP | needs an embeddings provider and anchor statements, which is a separate vendor decision |

## Consequences
- More realistic distributions, with a quote behind every number.
- An analyst call per answer batch adds cost, and the mapping model may add its own bias, so mappings are stored for audit.

## Links
- DESIGN §5.2, §14 #18
- REQUIREMENTS FR-INT-05, FR-INT-11; ROADMAP §4 item 4
