# Codemap: UI

> Generated 2026-10-28 from 1bc6290 by `node scripts/codemaps.mjs`. Do not edit outside the MANUAL block.
> Roots: `app`, `components`, `features` - 332 source files (tests omitted); grouped by directory.

## Data flow, entry points, gotchas
<!-- MANUAL:START (kept by scripts/codemaps.mjs; edit freely) -->
- **Layers (lint-enforced)**: `app/` routes compose `features/<area>` modules; `components/ui` (Base UI + shadcn primitives) < `components/{layout,charts,shared,hooks}` < `features/*`; components never import features, features never import each other; `app/` reaches the engine only via `@/lib/engine`.
- **Screens**: dashboard `app/page.tsx`, wizard `app/scenarios/new`, scenario hub `app/scenarios/[id]` (tabs: overview, knowledge, world, runs, reports, interviews), run page `app/runs/[groupId]`, report `app/reports/[id]`, `/settings`, `/access`, interview page `app/runs/[groupId]/interview`; `/dev/ui` is the component gallery (`ENABLE_DEV_UI=1`).
- **Design system**: tokens and themes in `app/globals.css` (validated by `pnpm check:tokens`); chart kit in `components/charts` (every chart has a table twin; price/distribution/demand-curve figures); layout shell in `components/layout`. Visual spec: `docs/UI_DESIGN_SYSTEM.md`.
- **Data**: every page reads the real routes: loaders in `app/**/load.ts` and `app/_loaders/world-page.ts` compose `features/*/queries`; `features/*/page-data.ts` re-exports the DTOs and holds the page compositions; no stubs or fixtures remain. `app/_chrome/page-shell.tsx` adds the masthead spend badge; the root layout adds the env-derived system banners and the Mock marker; `/settings` is read-only and `/access` is the access-code form. E2E specs seed real data through `tests/e2e/support/seed.ts`.
- **Gotchas**: server pages pass function props through client wrappers; Base UI Switch/Checkbox names need `aria-labelledby`; `cn` comes from `@/lib/utils`; CSV export uses the formula-injection guard; layout reads the `x-nonce` header (pages are dynamic).
<!-- MANUAL:END -->

## Modules by directory
- `app/_chrome/` (1) - page-shell
- `app/_loaders/` (1) - world-page
- `app/access/` (1) - page
- `app/actions/` (2) - example-pipeline, examples
- `app/dev/ui/` (3) - _samples-price, _samples, page
- `app/dev/ui/_sections/` (16) - charts-bars, charts-lift, charts-price, charts, confirm, feedback-demos, feedback, headers, primitives-overlays, primitives, scenarios-radio, scenarios, seeds, specimen, status, world-bits
- `app/` (7) - error, fonts, global-error, layout, loading, not-found, page
- `app/reports/[id]/` (2) - loading, page
- `app/runs/[groupId]/interview/` (3) - load, loading, page
- `app/runs/[groupId]/` (3) - load, loading, page
- `app/scenarios/[id]/` (7) - hub-live, hub-panel, load, loading, page, run-setup-panel, world-panel
- `app/scenarios/new/` (2) - page, wizard-client
- `app/settings/` (2) - loading, page
- `components/charts/` (31) - axis, bars-model, chart-figure, chart-legend, chart-tooltip, data-table, demand-curve-chart, describe, distribution-chart, distribution-figure, end-labels, label-layout, lift-chart, lift-model, metric-tile, palette, price-model, psm-chart, range-bar, ranked-bar-chart, segment-bar-editor, segment-bar, segment-shares, share-of-voice-chart, sparkline, texture-patterns, trajectory-chart, trajectory-figure, trajectory-model, transforms, use-chart-colors
- `components/layout/` (14) - app-shell, logo-mark, masthead-menu, masthead, nav-link, offline-strip, page-header, route-focus, system-banners, theme-menu, theme-provider, theme-toggle, toaster, trail
- `components/shared/` (26) - agent-avatar, callout, confirm-dialog, cost-badge, dot-meter, empty-state, error-state, evidence-badge, native-select, notify, observatory-window, preset-cards, preset-facts, replica-switcher, save-file, segment-chip, segmented-control, status-pill, stepper, table-export, table-format, use-element-size, use-element-width, use-incremental-poll, use-media-query, use-polled-resource
- `components/ui/` (20) - badge, button-variants, button, card, dialog, dropdown-menu, input, popover, progress, scroll-area, select, separator, sheet, skeleton, slider, switch, table, tabs, textarea, tooltip
- `features/access/` (1) - access-model
- `features/access/components/` (1) - access-form
- `features/interviews/` (11) - actions, chat-model, commands, hooks, page-data, panel-model, queries, results-model, schemas, url-state, use-interview-chat
- `features/interviews/components/` (20) - agent-picker, audience-field, chat-composer, chat-header, chat-turn, interview-chat, interview-shell, interview-tabs, interviews-tab, panel-builder, panel-progress, panel-results, panel-workspace, price-ladder-field, price-results, question-card, question-result, responses-table, starter-sets, yes-no-bars
- `features/knowledge/` (6) - actions, commands, graph-model, list-model, queries, schemas
- `features/knowledge/components/` (10) - draw-node, entity-detail, entity-graph-canvas, entity-graph, entity-list, extract-button, graph-keys, graph-toolbar, knowledge-tab, knowledge-workbench
- `features/reports/` (13) - actions, chart-data, chart-sources, citations, commands, comparison-model, export-model, export, page-data, queries, report-model, report-view-model, schemas
- `features/reports/components/` (26) - audit-accordion, audit-panel, audit-rail, change-our-mind, chart-spec-renderer, compare-runs-dialog, comparison-block, comparison-header, comparison-table, compliance-gate, export-menu, prediction-table, quote-card, recommendation-list, report-header, report-markdown, report-section, report-toc, report-view, reports-tab, risk-register, sidenotes, spec-figures, use-rail-preference, use-scrollspy, verdict-banner
- `features/runs/` (12) - actions, commands, feed-model, hooks, page-data, plan, queries, rounds-model, run-setup-model, schemas, timeline-axes, view-models
- `features/runs/components/` (27) - event-flags, event-scheduler, event-timeline, feed-list, forum-thread, live-feed, log-drawer, metric-charts, metric-tiles, more-metrics-sheet, post-card, replica-lanes, replica-slider, round-ticker, run-controls, run-group-monitor, run-progress-header, run-segments, run-setup-advanced, run-setup-sheet, runs-tab, schedule-editor, schedule-strip, sentiment-meter, stream-filters, thread-sheet, use-run-estimate
- `features/scenarios/` (13) - actions, commands, example-progress, examples, hooks, hub-model, hub-tabs-model, queries, samples, schemas, template-model, view-models, wizard-model
- `features/scenarios/components/` (22) - dashboard, edit-question, example-strip, hub-actions, hub-header, hub-tabs, overview-tab, pipeline-checklist, recent-runs, refresh-while-running, scenario-card-menu, scenario-card, scenario-wizard, template-card, template-gallery, use-autosave, use-wizard-flow, user-segments-editor, wizard-footer, wizard-step-population, wizard-step-question, wizard-summary
- `features/seeds/` (5) - actions, commands, hooks, schemas, seed-model
- `features/seeds/components/` (5) - seed-dropzone, seed-list, seed-text-form, seed-url-form, seeds-step
- `features/settings/components/` (2) - setting-card, settings-grid
- `features/settings/` (2) - queries, view-models
- `features/worlds/` (6) - actions, commands, page-data, queries, schemas, view-models
- `features/worlds/components/` (9) - agent-row, agent-table, build-world-panel, diversity-stats, ocean-bars, persona-drawer, segment-cards, world-tab, world-version-menu
