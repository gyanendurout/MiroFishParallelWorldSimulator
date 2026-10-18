# ADR-0023: Four-value verdict enum with E1-E5 evidence grades

- Status: Accepted, 2026-10-18
- Links: DESIGN.md s5.1, REQUIREMENTS.md FR-RPT-05/06, ENGINE.md (report engine)

## Context
Decision-memo reports need a verdict. Research shows all simulator output is directional
(under-dispersed, price-insensitive, uncalibrated), so an unqualified "Go" based only on
synthetic evidence would overstate certainty. A draft data model added a fifth, softer "go" value, which blurred the rule.

## Decision
Verdict enum is exactly `go | conditional_go | limited_release | no_go`. Evidence is graded
E1-E5; every simulator artifact is E4. A report whose evidence is synthetic-only is capped at
`conditional_go`, and its conditions must name the human-validation steps. `go` is allowed only
when `reports.human_evidence_attached` is true (post-MVP feature). Every report and quote card
displays its evidence grade.

## Alternatives considered
- A fifth, softer "go" value for synthetic-only reports (rejected: duplicates `conditional_go`, complicates UI).
- No verdict (rejected: the memo is the deliverable brand teams act on).

## Consequences
Honest framing by construction; the UI shows one banner and one badge; unlocking `go` later
needs only an evidence-attachment feature, not a schema change.
