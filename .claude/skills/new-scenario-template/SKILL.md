---
name: new-scenario-template
description: Use when adding a new scenario template, report template, question-bank entry, or worked example to Parallel World Simulator (lib/templates), with schema enum, docs and tests kept in sync.
---

# new-scenario-template

Lane A (`lib/templates/**`, `lib/engine/schemas/**`). Dispatch `pws-engine-engineer` on Sonnet for this work. Docs first, tests first.

## 1. Understand the existing shape

Read `docs/CODEMAPS/templates.md`, then the closest existing entry:

- Scenario templates: `lib/templates/scenario-templates.ts` (`SCENARIO_TEMPLATES`, `TEMPLATE_COMMUNITIES`, `EVENT_AUTHORS`)
- Report templates: `lib/templates/report-templates.ts` (`REPORT_TEMPLATE_DEFS`)
- Question bank / panel modules: `lib/templates/question-bank.ts`
- Schedules and presets: `lib/templates/round-schedules.ts`; price bands: `lib/templates/prices.ts`
- Worked examples: `lib/templates/examples/*.ts` registered in `examples/index.ts`
- Contracts: `lib/engine/schemas/templates.ts` and ids in `lib/engine/schemas/enums.ts` (`SCENARIO_TEMPLATE_IDS`)
  Spec: `docs/ENGINE.md` (templates, report templates, question bank), `docs/DATA_MODEL.md` (template enum), `docs/REQUIREMENTS.md`.

## 2. Docs first

Add the template to the spec docs (ENGINE templates section, DATA_MODEL enum list, UI wizard copy in `UI_DESIGN_SYSTEM.md` if user-visible). A new template id means a new enum value: that needs a migration (`pnpm db:generate --name <name>`, expand-only: new enum values are allowed) and is a Lane B change; coordinate via the plan.

## 3. Tests first

Add failing tests next to the template files (`lib/templates/*.test.ts`):

- the entry parses with its Zod schema (strict) and is deep-frozen (`deepFreeze`);
- ids are unique and slug-valid; every referenced segment, community, event author, question id and report section exists;
- default run events and schedule fit round limits; price ladder is ascending and inside `PRICE_BANDS`;
- for an example: its seeds ingest through `prepareSeed`, and the mock pipeline test (T2.11) still passes with it loaded.
  Run `pnpm exec vitest run lib/templates` and see them fail.

## 4. Implement

Add the data in the smallest files possible (keep files under 800 lines; one file per example). Question bank entries: id, kind, prompt, scale, and which modules suggest them. Re-export from `lib/templates/index.ts`. Prompt text with seed or user content goes through `untrusted()` in the prompt builders, never inline in template data.

## 5. Verify and finish

```bash
pnpm exec vitest run lib/templates lib/engine
pnpm lint && pnpm typecheck && pnpm test:coverage
pnpm test:e2e        # when the wizard or examples gallery shows it
```

Then the `update-knowledge` skill (codemaps and `docs/MEMORY.md`). Commit by pathspec: `git -c user.name="PWS Build" -c user.email="build@parallel-world-simulator.local" commit -m "feat(templates): <name>" -- lib/templates docs/...`.
