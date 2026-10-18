# ADR-0002: Inngest as the durable job driver over plain engine functions

## Status
Accepted, 2026-10-18

## Context
A default run group takes several minutes and about 1,500 model calls. Vercel functions stop after 300 s by default, and `after()` / `waitUntil` are bounded by the same limit and are not durable (R3). Runs need retries, checkpoints, cancellation, concurrency limits and visible progress. The owner chose Supabase plus Inngest (decision D1).

## Decision
The engine is a set of plain async TypeScript functions that read and write Postgres and never import Inngest. Inngest functions (SDK 4.24.x) orchestrate them as steps through `/api/inngest` (route `maxDuration = 300`, client `checkpointing.maxRuntime` ≈ 240 s): `extractKnowledge`, `buildWorld`, `startRunGroup`, `runSimulation`, `generateReport` and `runPanel`. Cancellation uses `cancelOn` plus a `runs.cancel_requested` flag checked at every step boundary. A `JobDriver` interface has two implementations, Inngest and inline (ADR-0012), that use identical step names.

## Alternatives considered
| Option | Why not chosen |
|---|---|
| Vercel Workflow DevKit | generally available only since 2026-04 and without a concurrency or throttle primitive (ADR-0015) |
| Trigger.dev | comparable capability; the owner preferred Inngest, which has a native Vercel marketplace integration |
| Client-driven ticks (the browser advances rounds) | stops when the tab closes, races between tabs, exposes job control to the client |
| One long function per run | exceeds the invocation cap and offers no step-level retry |

## Consequences
- Retries with backoff, step memoisation, concurrency keys and a dashboard come as configuration; the marketplace integration provisions the keys.
- Every step must be idempotent (upserts keyed by run, round and batch) because Inngest may re-execute it.
- The free plan allows 5 concurrent steps account-wide and 50k executions a month, so steps inside one run execute sequentially and parallelism comes from replicas; a default run group is about 230 steps (REQUIREMENTS NFR-22).
- One more service account, plus a local dev server or the inline driver during development.

## Links
- DESIGN §0 (D1), §3, §3.1, §3.2, §14 #2
- ADR-0010, ADR-0012, ADR-0015
- REQUIREMENTS FR-RUN-13…16, NFR-02, NFR-08
