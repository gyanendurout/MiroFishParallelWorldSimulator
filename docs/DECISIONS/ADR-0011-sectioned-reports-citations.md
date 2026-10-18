# ADR-0011: Section-wise reports from an evidence pack with citation validation

## Status
Accepted, 2026-10-18

## Context
Writing a whole report in one long prompt over raw run data is slow, exceeds step budgets and invites invented quotes. The reference project's reports were prose sections assembled by a retrieval-tool loop with text-parsed tool calls, and had no charts, tables, citation ids or confidence (R2).

## Decision
Build a deterministic evidence pack — configuration, metric series with bands, per-segment series, the numeric-only baseline, narratives, top posts with author segments, cascades, cost, panels and key facts — then write each template section in parallel with the writer model from that pack only, then run a summary-and-predictions pass, then assemble. Every quote must cite a post id in the pack and match its stored text; failing quotes are dropped and counted. Charts are ChartSpec JSON over pack series, rendered client-side. The output is stored as `reports.sections` and `reports.predictions`.

## Alternatives considered
| Option | Why not chosen |
|---|---|
| One long prompt | step-size overruns, weak structure, unverifiable quotes |
| Retrieval-tool agent loop writing free text | fragile parsing, fabricated tool results, no stable evidence ids |

## Consequences
- Claims are checkable and auditable, and a failed section can be retried alone.
- Coherence across sections depends on the summary pass.
- The pack is bounded (top posts per round), so long-tail evidence can be missing; the audit panel states the pack size.

## Links
- DESIGN §5.1, §14 #11
- ADR-0020
- REQUIREMENTS FR-RPT-02, FR-RPT-03, FR-RPT-08, FR-RPT-09
