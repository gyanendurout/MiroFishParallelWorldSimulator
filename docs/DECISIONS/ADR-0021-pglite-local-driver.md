# ADR-0021: PGlite as the zero-setup local and test database driver

## Status
Accepted, 2026-10-18

## Context
A fresh clone should run with no accounts (DESIGN §2.6), and tests need real Postgres semantics (enums, JSONB, cascades) without Docker or network access. A Supabase development project per developer needs an account and network access.

## Decision
`DATABASE_DRIVER` selects `postgres` (Supabase, production) or `pglite`; PGlite is the default when `DATABASE_URL` is unset and stores its data in `./.data/pglite`. Tests use in-memory PGlite. Both drivers share the same Drizzle schema and migrations folder. Together with the mock provider and the inline driver, `pnpm dev` works on a fresh clone.

## Alternatives considered
| Option | Why not chosen |
|---|---|
| Docker Postgres | Docker needed on every machine and runner |
| A Supabase development project per developer | accounts, network access, shared state |
| SQLite | a different SQL dialect without Postgres enums or JSONB semantics |

## Consequences
- Zero-setup onboarding, demos and deterministic tests on identical migrations.
- PGlite is not for production; extensions, pooling and concurrency differ, so a staging check against Supabase precedes releases.
- On Windows, one PGlite directory per process avoids file locks.
- `./.data/` must be listed in `.gitignore`.

## Links
- DESIGN §2.6, §14 #21
- ADR-0003, ADR-0012
- REQUIREMENTS FR-MOCK-04, NFR-21
