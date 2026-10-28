# Codemaps

Token-lean architecture maps, one per area. Read the relevant codemap before grepping the tree.

> Generated 2026-10-28 from 1bc6290 (all build lanes merged, UI cut-over done) by `node scripts/codemaps.mjs`.

| Area | File | Source roots |
|---|---|---|
| Engine | [engine.md](engine.md) | `lib/engine` |
| AI layer | [ai.md](ai.md) | `lib/ai` |
| Database | [db.md](db.md) | `lib/db` |
| Jobs | [jobs.md](jobs.md) | `lib/jobs` |
| Ingest | [ingest.md](ingest.md) | `lib/ingest` |
| API routes | [api.md](api.md) | `app/api` |
| UI | [ui.md](ui.md) | `app`, `components`, `features` |
| Templates | [templates.md](templates.md) | `lib/templates` |

Each file has (1) a hand-written block between `MANUAL:START` and `MANUAL:END` (entry points, data flow, gotchas, current-state caveats) and (2) a generated list of modules with key exports. Each is at most 200 lines.

## Regenerate
```bash
node scripts/codemaps.mjs            # rewrite the generated parts, keep the MANUAL blocks
node scripts/codemaps.mjs --check    # every codemap exists and is within 200 lines
```
Done by the `update-knowledge` skill and the `pws-docs-keeper` agent after every merged change. Update the SHA and date line above when you regenerate.

Specs remain the source of truth (`docs/design/DESIGN.md`, `ARCHITECTURE.md`, `DATA_MODEL.md`, `API.md`, `ENGINE.md`); codemaps only say where things are.
