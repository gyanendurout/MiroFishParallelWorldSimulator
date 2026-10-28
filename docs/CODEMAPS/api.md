# Codemap: API routes

> Generated 2026-10-28 from 1bc6290 by `node scripts/codemaps.mjs`. Do not edit outside the MANUAL block.
> Roots: `app/api` - 30 source files (tests omitted).

## Data flow, entry points, gotchas
<!-- MANUAL:START (kept by scripts/codemaps.mjs; edit freely) -->
- **Contract**: `docs/API.md`. Every route returns the `{ ok, data } | { ok, error }` envelope (`lib/utils/api.ts`), validates input with Zod, maps `AppError` codes to HTTP status; ids are validated before reaching repositories.
- **Cross-cutting**: `proxy.ts` (repo root) sets the per-request CSP nonce and enforces the optional `ACCESS_CODE` gate (`/api/access` POST sets the cookie, DELETE clears it); `/api/health` reports DB/provider/driver mode; `/api/inngest` serves job functions; `/api/fixtures/interviews` is a TEMPORARY contract stub for fixture agents (`USE_FIXTURES`; removed at T4.7.5).
- **Server actions** (`app/actions/*`) wrap commands for UI forms (examples load/try/reset).
- **State on this branch**: T3.3 routes (worlds, run groups, reports, interviews, panels, exports) are not built yet; the list above is the complete current surface.
<!-- MANUAL:END -->

## Routes
- `/api/access` POST DELETE (`app/api/access/route.ts`)
- `/api/health` GET (`app/api/health/route.ts`)
- `/api/inngest`  (`app/api/inngest/route.ts`)
- `/api/interviews/:id/retry` POST (`app/api/interviews/[id]/retry/route.ts`)
- `/api/interviews/:id` GET (`app/api/interviews/[id]/route.ts`)
- `/api/interviews/panel` POST (`app/api/interviews/panel/route.ts`)
- `/api/interviews` POST (`app/api/interviews/route.ts`)
- `/api/reports/:id/export` GET (`app/api/reports/[id]/export/route.ts`)
- `/api/reports/:id/retry` POST (`app/api/reports/[id]/retry/route.ts`)
- `/api/reports/:id` GET (`app/api/reports/[id]/route.ts`)
- `/api/reports` POST (`app/api/reports/route.ts`)
- `/api/run-groups/:id/cancel` POST (`app/api/run-groups/[id]/cancel/route.ts`)
- `/api/run-groups/:id/resume` POST (`app/api/run-groups/[id]/resume/route.ts`)
- `/api/run-groups/:id` GET (`app/api/run-groups/[id]/route.ts`)
- `/api/run-groups/estimate` POST (`app/api/run-groups/estimate/route.ts`)
- `/api/run-groups` POST (`app/api/run-groups/route.ts`)
- `/api/runs/:id/agent-states` GET (`app/api/runs/[id]/agent-states/route.ts`)
- `/api/runs/:id/posts` GET (`app/api/runs/[id]/posts/route.ts`)
- `/api/runs/:id/rounds` GET (`app/api/runs/[id]/rounds/route.ts`)
- `/api/runs/:id` GET (`app/api/runs/[id]/route.ts`)
- `/api/scenarios/:id/extract` POST (`app/api/scenarios/[id]/extract/route.ts`)
- `/api/scenarios/:id/graph` GET (`app/api/scenarios/[id]/graph/route.ts`)
- `/api/scenarios/:id` GET PATCH DELETE (`app/api/scenarios/[id]/route.ts`)
- `/api/scenarios/:id/seeds` POST (`app/api/scenarios/[id]/seeds/route.ts`)
- `/api/scenarios/:id/worlds` POST (`app/api/scenarios/[id]/worlds/route.ts`)
- `/api/scenarios` GET POST (`app/api/scenarios/route.ts`)
- `/api/seeds/:id` DELETE (`app/api/seeds/[id]/route.ts`)
- `/api/worlds/:id/rebuild` POST (`app/api/worlds/[id]/rebuild/route.ts`)
- `/api/worlds/:id` GET (`app/api/worlds/[id]/route.ts`)
- `/api/worlds/:id/spec` PATCH (`app/api/worlds/[id]/spec/route.ts`)
