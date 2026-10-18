# ADR-0015: Keep Inngest although Vercel Workflows is generally available

## Status
Accepted, 2026-10-18

## Context
Vercel Workflows became generally available on 2026-04-16 (`workflow` 5.2.2). It offers durable steps natively on Vercel, which would remove one vendor, but it has no concurrency or throttle primitive (R3). PWS relies on concurrency limits for `MAX_CONCURRENT_RUNS`, on cancellation and on mature retries, and the owner prefers Inngest.

## Decision
Keep Inngest as the production job driver (ADR-0002). Keep the `JobDriver` interface (`lib/jobs/driver.ts`) narrow, so a Workflows driver can be added later without engine changes.

## Alternatives considered
| Option | Why not chosen |
|---|---|
| Switch to Vercel Workflows now | no built-in concurrency or throttling; a newer API with more churn; owner preference |
| Support both drivers from the start | double testing for no current benefit |

## Consequences
- Concurrency, throttling and cancellation remain configuration rather than code.
- One more vendor and set of keys to manage.
- The driver seam must stay honest: parity tests check identical step names and job events across the inline and Inngest drivers (REQUIREMENTS FR-MOCK-05). A Workflows driver is a roadmap item.

## Links
- DESIGN §3, §14 #15
- ADR-0002
- ROADMAP §5 item 3
