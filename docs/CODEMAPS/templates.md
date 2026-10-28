# Codemap: Templates

> Generated 2026-10-28 from 1bc6290 by `node scripts/codemaps.mjs`. Do not edit outside the MANUAL block.
> Roots: `lib/templates` - 13 source files (tests omitted).

## Data flow, entry points, gotchas
<!-- MANUAL:START (kept by scripts/codemaps.mjs; edit freely) -->
- **Static, frozen data** (`freeze.ts` `deepFreeze`; every export is read-only): scenario templates (`scenario-templates.ts`, community and event-author defaults), report templates (`report-templates.ts`, evidence-grade and synthetic-evidence labels), round schedules and run presets (`round-schedules.ts`), question bank and suggested panel modules (`question-bank.ts`), price bands and Gabor-Granger ladder (`prices.ts`), segment library and actor overlay (`example-library.ts`), and three worked examples (`examples/*`: approval-shock, premium-price-ladder, value-challenger).
- **Entry point**: import from `lib/templates/index.ts`. Consumers: engine population/rounds/report/interview modules and the wizard UI.
- **Adding one**: use the `new-scenario-template` skill. Template ids are enums in `lib/engine/schemas/enums.ts` (`SCENARIO_TEMPLATE_IDS`) and must stay in sync with DATA_MODEL and the DB enum (migration needed for a new id).
<!-- MANUAL:END -->

## Modules and key exports
- `lib/templates/example-library.ts` - SEGMENT_LIBRARY, DEFAULT_LIBRARY_SHARES, ACTOR_OVERLAY, actorOverlayCount
- `lib/templates/examples/approval-shock.ts` - APPROVAL_SHOCK
- `lib/templates/examples/index.ts` - EXAMPLES, exampleByKey
- `lib/templates/examples/premium-price-ladder.ts` - PREMIUM_PRICE_LADDER
- `lib/templates/examples/shared.ts` - AS_OF, dated, MARKET_FACTS_SEED, GENERIC_COMPETITORS, KESTREL
- `lib/templates/examples/value-challenger.ts` - VALUE_CHALLENGER
- `lib/templates/freeze.ts` - deepFreeze
- `lib/templates/index.ts` - ACTOR_OVERLAY, DEFAULT_LIBRARY_SHARES, SEGMENT_LIBRARY, actorOverlayCount, EXAMPLES, +34
- `lib/templates/prices.ts` - PRICE_BANDS, PriceBand, FLAGSHIP_PRICE_RANGE, DEFAULT_GG_LADDER, priceBandOf, +1
- `lib/templates/question-bank.ts` - QUESTION_BANK, SUGGESTED_PANEL_MODULES
- `lib/templates/report-templates.ts` - SYNTHETIC_EVIDENCE_LABEL, EVIDENCE_GRADE_LABEL, MOCK_MODE_LABEL, REPORT_TEMPLATE_DEFS, REPORT_TEMPLATES
- `lib/templates/round-schedules.ts` - ROUND_SCHEDULES, FIRST_ROUND_START_MINUTE, RUN_PRESETS
- `lib/templates/scenario-templates.ts` - TEMPLATE_COMMUNITIES, EVENT_AUTHORS, eventAt, SCENARIO_TEMPLATES, scenarioTemplate, +1
