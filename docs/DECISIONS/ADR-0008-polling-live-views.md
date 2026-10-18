# ADR-0008: Polling (2–3 s) for live views

## Status
Accepted, 2026-10-18

## Context
The live run page must show progress, metrics and arriving posts every few seconds to a handful of users. Vercel functions are request-scoped and time-limited, Supabase Realtime would need channel authorisation, and the local PGlite and inline modes have no push channel.

## Decision
Clients poll route handlers every 2–3 s while a run is active (`GET /api/run-groups/:id`, `GET /api/runs/:id`, and posts with a cursor) and stop at terminal states. The UI applies each poll as one batch, so the screen changes at most once per poll.

## Alternatives considered
| Option | Why not chosen |
|---|---|
| Supabase Realtime | needs an authorisation design (accounts or signed broadcasts) and is unavailable on PGlite; roadmap v1.2 |
| Server-sent events or WebSockets | long-lived connections conflict with function duration limits on serverless |

## Consequences
- The simplest option, identical in production, local and test modes.
- Up to about 3 s of latency and extra requests, bounded by the small number of users.
- An upgrade path exists without engine changes (ROADMAP v1.2, FR-RUN-19).

## Links
- DESIGN §2.2, §14 #8
- REQUIREMENTS FR-RUN-11, NFR-03; ROADMAP §4 item 5
