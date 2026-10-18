# ADR-0012: Zero-infrastructure tests — PGlite, mock provider and inline driver

## Status
Accepted, 2026-10-18

## Context
Tests must be deterministic, fast and free, and must run on harness agents' machines and in CI without accounts, Docker or network access to a model provider.

## Decision
Unit tests (Vitest) cover samplers, feed ranking, opinion math, metrics, PSM and Gabor-Granger math, schema validators, prompt builders (snapshots), the SSRF guard and the chunker. Integration tests apply the real migrations to PGlite and run the full pipeline with `AI_PROVIDER=mock` and `JOB_DRIVER=inline`: scenario → extract → world → run → report → panel. End-to-end tests (Playwright) run against `next dev` in the same mode at 390, 768 and 1280 px in both themes. Coverage target: 80% on `lib/**`.

## Alternatives considered
| Option | Why not chosen |
|---|---|
| Docker Postgres in CI | needs Docker on every agent machine and runner |
| Recorded model fixtures | brittle when prompts change; no generation logic under test |
| Live provider in CI | cost, rate limits, non-determinism |

## Consequences
- Deterministic, zero-cost suites that exercise production code paths; only the drivers differ.
- Mock output does not validate prompt quality, so a live smoke test (`scripts/smoke-live.ts`) runs before releases.
- PGlite differs from Supabase in extensions and pooling; a staging check covers the gap (ADR-0021).

## Links
- DESIGN §10, §14 #12
- ADR-0004, ADR-0021, ADR-0022
- REQUIREMENTS FR-MOCK-01…05, NFR-05, NFR-20
