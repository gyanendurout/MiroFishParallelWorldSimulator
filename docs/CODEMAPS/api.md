# Codemap: API routes

> Generated 2026-10-24 from 13bd11c by `node scripts/codemaps.mjs`. Do not edit outside the MANUAL block.
> Roots: `app/api` - 10 source files (tests omitted).

## Data flow, entry points, gotchas
<!-- MANUAL:START (kept by scripts/codemaps.mjs; edit freely) -->
- **Contract**: `docs/API.md`. Every route returns the `{ ok, data } | { ok, error }` envelope (`lib/utils/api.ts`), validates input with Zod, maps `AppError` codes to HTTP status; ids are validated before reaching repositories.
- **Cross-cutting**: `proxy.ts` (repo root) sets the per-request CSP nonce and enforces the optional `ACCESS_CODE` gate (`/api/access` POST sets the cookie, DELETE clears it); `/api/health` reports DB/provider/driver mode; `/api/inngest` serves job functions; `/api/fixtures/interviews` is a TEMPORARY contract stub for fixture agents (`USE_FIXTURES`; removed at T4.7.5).
- **Server actions** (`app/actions/*`) wrap commands for UI forms (examples load/try/reset).
- **State on this branch**: T3.3 routes (worlds, run groups, reports, interviews, panels, exports) are not built yet; the list above is the complete current surface.
<!-- MANUAL:END -->

## Routes
- `/api/access` POST DELETE (`app/api/access/route.ts`)
- `/api/fixtures/interviews` POST (`app/api/fixtures/interviews/route.ts`)
- `/api/health` GET (`app/api/health/route.ts`)
- `/api/inngest`  (`app/api/inngest/route.ts`)
- `/api/scenarios/:id/extract` POST (`app/api/scenarios/[id]/extract/route.ts`)
- `/api/scenarios/:id/graph` GET (`app/api/scenarios/[id]/graph/route.ts`)
- `/api/scenarios/:id` GET PATCH DELETE (`app/api/scenarios/[id]/route.ts`)
- `/api/scenarios/:id/seeds` POST (`app/api/scenarios/[id]/seeds/route.ts`)
- `/api/scenarios` GET POST (`app/api/scenarios/route.ts`)
- `/api/seeds/:id` DELETE (`app/api/seeds/[id]/route.ts`)
