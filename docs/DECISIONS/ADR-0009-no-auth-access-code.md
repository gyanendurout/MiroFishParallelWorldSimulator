# ADR-0009: No authentication; optional access-code gate

## Status
Accepted, 2026-10-18

## Context
PWS serves a handful of internal users. The owner decided against accounts for now (decision D2) but wants a one-variable way to protect a deployment URL.

## Decision
The MVP has no user accounts. When `ACCESS_CODE` is set, middleware/proxy requires a signed session cookie (jose; HttpOnly, Secure, SameSite=Lax, 30-day expiry) obtained by entering the code: pages redirect to an access page and APIs return 401. `/api/inngest` is protected by Inngest request signing, and `/api/health` stays open but returns status only. Rotating the code invalidates existing sessions. When the variable is unset, the app is open.

## Alternatives considered
| Option | Why not chosen |
|---|---|
| Accounts and roles (Supabase Auth) | not needed for a handful of users today; roadmap v1.2 |
| Platform-level deployment protection | plan-dependent and outside the app's control |
| HTTP basic authentication | poor UX, no sign-out, credentials sent with every request |

## Consequences
- No friction by default; protection is one environment variable away.
- No per-user attribution, audit trail or permissions; one shared secret that must be rotated by hand.
- Accounts will supersede this ADR (ROADMAP v1.2).

## Links
- DESIGN §0 (D2), §9, §14 #9
- REQUIREMENTS FR-ACC-01…07, NFR-13
