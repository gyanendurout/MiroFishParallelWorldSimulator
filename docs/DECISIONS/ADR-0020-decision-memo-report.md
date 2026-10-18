# ADR-0020: Decision-memo report with verdict, evidence grade, risk framing and audit panel

## Status
Accepted, 2026-10-18

## Context
The brand team needs decision-ready output, not prose. Launch-readiness practice ends in one of four categories (Go, Conditional go with named conditions, Limited or phased release, No-go), frames each risk by probability, impact, proximity and recoverability, and never downgrades regulatory conditions into ordinary follow-ups (R5). The research report adds an evidence-grade scale (E1–E5) under which all simulator output is E4 and synthetic-only recommendations stop at Conditional go. The reference project's reports were qualitative prose without charts, tables, citation ids or confidence, although its audit-trail column was a useful idea (R2).

## Decision
The primary template is the Launch & Pricing Decision Memo: verdict and evidence table, executive summary, headline predictions with bands, how the conversation evolved, segment deep-dive, price and value perception, narratives and objections, competitive context, risk register, compliance & certification gate, recommendations, a confidence statement ("what would change our mind"), scenario comparison, and methodology with the mandatory synthetic-evidence label. Every report shows its evidence grade on the first screen. With only E4 evidence, or with an open compliance condition, the verdict cannot exceed Conditional go. A "How this report was built" audit panel shows evidence-pack statistics, models and seeds, citation results, verdict downgrades, the numeric-only baseline comparison, time and cost. Four further templates share the frame (REQUIREMENTS FR-RPT-01).

## Alternatives considered
| Option | Why not chosen |
|---|---|
| Prose-only narrative report | not decision-ready; hides uncertainty |
| Dashboard without narrative | no recommendation and no reasoning trail |
| Verdict without a ceiling | overstates synthetic evidence |

## Consequences
- Skimmable, decision-ready output whose limits are explicit.
- A verdict invites over-trust; the label, grade, bands, ceiling and audit panel counter it.
- Templates and checklists (paddle risk themes, compliance items) are content that must be maintained.
- An unconditional Go requires attached human evidence (ROADMAP v1.2).

## Links
- DESIGN §5.1, §14 #20
- ADR-0011
- REQUIREMENTS FR-RPT-01…18; `reports/Parallel world simulator build research.md`; R5 §2
