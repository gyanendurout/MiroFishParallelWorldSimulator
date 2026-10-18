# ADR-0022: Unit tests colocated; integration and end-to-end tests under `tests/`

## Status
Accepted, 2026-10-18

## Context
Harness agents navigate by file, so tests placed next to the code they cover are found and updated with it. Integration tests need shared fixtures (PGlite, the mock pipeline), and end-to-end tests need Playwright configuration.

## Decision
Unit tests live beside their modules as `lib/**/*.test.ts` (component tests are colocated too). Integration tests live in `tests/integration/` and end-to-end tests in `tests/e2e/`. Coverage is measured on `lib/**` with an 80% target.

## Alternatives considered
| Option | Why not chosen |
|---|---|
| Everything under `tests/` | mirrored trees drift, and agents miss tests when they edit code |
| Everything colocated | shared integration fixtures end up scattered across modules |

## Consequences
- Tests are discoverable and travel with the code.
- The Vitest configuration must include the colocated and integration globs and exclude e2e; coverage must exclude test files.

## Links
- DESIGN §2.5, §10, §14 #22
- ADR-0012
- REQUIREMENTS NFR-20
