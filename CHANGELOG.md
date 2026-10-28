# Changelog

All notable changes to Parallel World Simulator are listed here. The format follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/) and the project uses [Semantic Versioning](https://semver.org/).

## [0.1.0] - 2026-10-28

First complete build: from a question and seed material to a cited decision report, running locally with no accounts and deployable to Vercel with Supabase and Inngest.

### Added

**Product flow**

- Scenario wizard with question, seed documents (paste, upload, URL) and scenario templates; a dashboard, scenario hub (overview, knowledge, world, runs, reports, interviews), run monitor, report and interview pages.
- Worked examples that run end to end ("Try an example", "Load examples").
- Settings page (read-only view of provider, models, drivers, caps, gate and prompt-logging status), spend badge in the masthead, system banners (mock mode, caps), and the `/access` page for the optional access code.

**Simulation engine** (`lib/engine`)

- Knowledge extraction: chunking, entity, relation and fact extraction, normalised merge with salience ranking.
- Population: segments, named actors and communities, attribute-first agent sampling with LLM-written bios, follow graph.
- Round engine on a simulated Feed and Forum: scheduled events, LLM-active agents, a numeric exposure update for all other agents, metrics and narratives per round, replicas per variant.
- Report engine: evidence pack, sections with validated citations, verdict with evidence grade, charts, predictions, risks and recommendations, Markdown export.
- Interviews and panels: single-agent chat, free-text answers mapped to scales, Van Westendorp PSM, Gabor-Granger and MaxDiff-lite.
- Deterministic seeded random streams; the mock provider is byte-identical across runs and after resume.

**Platform**

- Two job drivers behind one contract: Inngest (production) and an inline driver (local), with idempotent failure handling, cancel and resume.
- Postgres schema (23 tables) with Drizzle migrations, repositories and state machines; embedded PGlite for local use.
- Ingestion: SSRF-guarded URL fetch, PDF, DOCX, HTML, Markdown and text parsers with size, magic-byte and complexity bounds.
- API routes with a single `{ ok, data } | { ok, error }` envelope, ETag polling, pagination and CSV export with a formula-injection guard.
- AI layer on the Vercel AI SDK: Anthropic, OpenAI, OpenRouter and a deterministic mock; two-layer schemas (provider-safe and strict with repair), retry and rate-limit handling, a cost ledger and cost caps with pre-flight estimates.
- Security: nonce-based CSP and security headers in `proxy.ts`, optional `ACCESS_CODE` gate with a signed cookie, signed-only `/api/inngest`, redacting logger.

**Design system and UI**

- Tokenised theme (light and dark), chart kit with table twins (trajectory, distribution, share of voice, lift, PSM, demand curve), accessible components built on Base UI and shadcn.

**Quality and harness**

- Vitest unit and integration suites (2,808 tests across 291 files; 80% coverage gate on `lib/**`, actual 97.6 / 88.0 / 97.1 / 98.6), Playwright e2e in mock mode (66 passed, 2 runtime-guard skips), design-token audit, GitHub Actions CI workflow.
- Claude Code harness: `/enhance` loop, `pws-*` agents, skills, safety hooks, codemaps, long-term memory (`docs/HARNESS.md`).

### Security

- Phase 5 review: no critical or high findings open; low findings L1 to L5 fixed, medium M1 (`/access` page) fixed. Parser hardening for HTML, DOCX and PDF inputs. AgentShield configuration scan: A (97/100).

### Known limitations

See `docs/HANDOFF.md` (quota panels, "Try an example" double-click duplicate, 500-post thread cap, PDF LZW/RunLength residual risk, mock runs with one replica and no forum posts, 390 px run-log bar overlap, mock evidence capped at conditional go).

