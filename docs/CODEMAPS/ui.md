# Codemap: UI

> Generated 2026-10-24 from 13bd11c by `node scripts/codemaps.mjs`. Do not edit outside the MANUAL block.
> Roots: `app`, `components`, `features` - 239 source files (tests omitted); grouped by directory.

## Data flow, entry points, gotchas
<!-- MANUAL:START (kept by scripts/codemaps.mjs; edit freely) -->
- **Layers (lint-enforced)**: `app/` routes compose `features/<area>` modules; `components/ui` (Base UI + shadcn primitives) < `components/{layout,charts,shared,hooks}` < `features/*`; components never import features, features never import each other; `app/` reaches the engine only via `@/lib/engine`.
- **Screens**: dashboard `app/page.tsx`, wizard `app/scenarios/new`, scenario hub `app/scenarios/[id]` (tabs: overview, knowledge, world, runs, reports, interviews), run page `app/runs/[groupId]`, report `app/reports/[id]`, `/settings`, `/access`, interview page `app/runs/[groupId]/interview`; `/dev/ui` is the component gallery (`ENABLE_DEV_UI=1`).
- **Design system**: tokens and themes in `app/globals.css` (validated by `pnpm check:tokens`); chart kit in `components/charts` (every chart has a table twin; price/distribution/demand-curve figures); layout shell in `components/layout`. Visual spec: `docs/UI_DESIGN_SYSTEM.md`.
- **Data**: every page reads the real routes: loaders in `app/**/load.ts` and `app/_loaders/world-page.ts` compose `features/*/queries`; `features/*/page-data.ts` re-exports the DTOs and holds the page compositions; no stubs or fixtures remain. `app/_chrome/page-shell.tsx` adds the masthead spend badge; the root layout adds the env-derived system banners and the Mock marker; `/settings` is read-only and `/access` is the access-code form. E2E specs seed real data through `tests/e2e/support/seed.ts`.
- **Gotchas**: server pages pass function props through client wrappers; Base UI Switch/Checkbox names need `aria-labelledby`; `cn` comes from `@/lib/utils`; CSV export uses the formula-injection guard; layout reads the `x-nonce` header (pages are dynamic).
<!-- MANUAL:END -->

## Modules by directory
- `app/actions/` (1) - examples
- `app/dev/ui/` (3) - _samples-price, _samples, page
- `app/dev/ui/_sections/` (15) - charts-bars, charts-price, charts, confirm, feedback-demos, feedback, headers, primitives-overlays, primitives, scenarios-radio, scenarios, seeds, specimen, status, world-bits
- `app/` (6) - error, fonts, layout, loading, not-found, page
- `app/runs/[groupId]/interview/` (3) - load, loading, page
- `app/scenarios/[id]/` (7) - hub-live, hub-panel, load, loading, page, run-setup-panel, world-panel
- `app/scenarios/new/` (2) - page, wizard-client
- `components/charts/` (28) - axis, bars-model, chart-figure, chart-legend, chart-tooltip, data-table, demand-curve-chart, describe, distribution-chart, distribution-figure, end-labels, label-layout, metric-tile, palette, price-model, psm-chart, ranked-bar-chart, segment-bar-editor, segment-bar, segment-shares, share-of-voice-chart, sparkline, texture-patterns, trajectory-chart, trajectory-figure, trajectory-model, transforms, use-chart-colors
- `components/layout/` (13) - app-shell, logo-mark, masthead-menu, masthead, nav-link, offline-strip, page-header, route-focus, theme-menu, theme-provider, theme-toggle, toaster, trail
- `components/shared/` (23) - agent-avatar, callout, confirm-dialog, cost-badge, empty-state, error-state, evidence-badge, native-select, notify, observatory-window, preset-cards, preset-facts, replica-switcher, segment-chip, segmented-control, status-pill, stepper, table-export, table-format, use-element-size, use-element-width, use-media-query, use-polled-resource
- `components/ui/` (20) - badge, button-variants, button, card, dialog, dropdown-menu, input, popover, progress, scroll-area, select, separator, sheet, skeleton, slider, switch, table, tabs, textarea, tooltip
- `features/interviews/` (9) - chat-model, contract-stub, fixtures, hooks, panel-model, results-model, stub-actions, url-state, use-interview-chat
- `features/interviews/components/` (20) - agent-picker, audience-field, chat-composer, chat-header, chat-turn, interview-chat, interview-shell, interview-tabs, interviews-tab, panel-builder, panel-progress, panel-results, panel-workspace, price-ladder-field, price-results, question-card, question-result, responses-table, starter-sets, yes-no-bars
- `features/knowledge/` (7) - actions, commands, fixtures, graph-model, list-model, queries, schemas
- `features/knowledge/components/` (10) - draw-node, entity-detail, entity-graph-canvas, entity-graph, entity-list, extract-button, graph-keys, graph-toolbar, knowledge-tab, knowledge-workbench
- `features/reports/components/` (2) - compare-runs-dialog, reports-tab
- `features/reports/` (1) - stub-actions
- `features/runs/components/` (8) - event-scheduler, replica-slider, run-setup-advanced, run-setup-sheet, runs-tab, schedule-editor, schedule-strip, use-run-estimate
- `features/runs/` (2) - run-setup-model, stub-actions
- `features/scenarios/` (13) - actions, commands, examples, fixtures, hooks, hub-fixture, hub-model, hub-tabs-model, queries, schemas, template-model, view-models, wizard-model
- `features/scenarios/components/` (22) - dashboard, edit-question, example-strip, hub-actions, hub-header, hub-tabs, overview-tab, pipeline-checklist, recent-runs, refresh-while-running, scenario-card-menu, scenario-card, scenario-wizard, template-card, template-gallery, use-autosave, use-wizard-flow, user-segments-editor, wizard-footer, wizard-step-population, wizard-step-question, wizard-summary
- `features/seeds/` (5) - actions, commands, hooks, schemas, seed-model
- `features/seeds/components/` (5) - seed-dropzone, seed-list, seed-text-form, seed-url-form, seeds-step
- `features/settings/` (1) - queries
- `features/worlds/components/` (9) - agent-row, agent-table, build-world-panel, diversity-stats, ocean-bars, persona-drawer, segment-cards, world-tab, world-version-menu
- `features/worlds/` (4) - contract-stub, fixtures, stub-actions, view-models
