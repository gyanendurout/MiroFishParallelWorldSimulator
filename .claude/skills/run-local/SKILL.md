---
name: run-local
description: Use when you need to start Parallel World Simulator locally to see a change working - zero-setup mode (PGlite, mock provider, inline jobs, no accounts) or full-fidelity mode (Supabase dev project, Inngest Dev Server, real Anthropic key).
---

# run-local

Source of truth: `docs/DEPLOYMENT.md` section 11.

## Zero setup (default; no accounts, no spend)

```bash
pnpm install --frozen-lockfile
pnpm dev                 # http://localhost:3000, PGlite in .data/pglite, mock AI, inline jobs
```

- The masthead shows the mock banner. `GET /api/health` should report database ok, provider mock, jobs inline.
- Load sample data from the dashboard ("Load examples"). Component gallery: `/dev/ui`.
- Reset data: stop the server, then `pnpm db:reset`. A PGlite lock error means a second process holds `.data/pglite`; stop it first. After a schema change old local dirs need `pnpm db:reset`.
- A second checkout in parallel: use another port (`pnpm dev -- -p 3001`) and a different `PGLITE_DIR`.

## Full fidelity (real services; spends money)

Only with the owner's say-so and their own keys. Never read or print `.env*` values; the user creates `.env.local` themselves:

```
DATABASE_URL=<Supabase DEV project, transaction pooler 6543, ?sslmode=require>
DIRECT_URL=<same project, session pooler 5432, ?sslmode=require>
JOB_DRIVER=inngest
INNGEST_DEV=1
AI_PROVIDER=anthropic
ANTHROPIC_API_KEY=<key>
MAX_REPLICA_COST_USD=0.50
```

```bash
pnpm db:migrate
pnpm inngest:dev          # terminal 1, UI http://localhost:8288
pnpm dev:inngest          # terminal 2 (JOB_DRIVER=inngest INNGEST_DEV=1)
```

Never point these at the production database. Keep `MAX_REPLICA_COST_USD` low while testing.

## Mixed modes

| Goal                              | DB     | Jobs               | AI                 |
| --------------------------------- | ------ | ------------------ | ------------------ |
| UI work and demos                 | PGlite | inline             | mock               |
| Debug orchestration without spend | PGlite | Inngest Dev Server | mock               |
| Prompt work, small real runs      | PGlite | inline             | anthropic, low cap |

## Seeing a change work

Run the app, drive the flow in a browser or with `pnpm test:e2e` (starts its own server on port 3100 in mock mode; `E2E_PORT` for a second checkout). Report what you observed, not just that tests passed.
