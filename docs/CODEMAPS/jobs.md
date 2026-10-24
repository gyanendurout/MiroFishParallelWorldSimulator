# Codemap: Jobs

> Generated 2026-10-24 from 13bd11c by `node scripts/codemaps.mjs`. Do not edit outside the MANUAL block.
> Roots: `lib/jobs` - 11 source files (tests omitted).

## Data flow, entry points, gotchas
<!-- MANUAL:START (kept by scripts/codemaps.mjs; edit freely) -->
- **Entry points**: producers call `getJobDriver()` (`runtime.ts`) and `enqueue` events (`events.ts` schemas; `enqueue.ts` `enqueueOrFail` marks the entity failed if scheduling fails). Consumers are `JobDefinition`s (`driver.ts`) registered in `functions/index.ts`; `app/api/inngest` serves them to Inngest.
- **Two drivers, one contract**: `drivers/inline.ts` (default locally: `kick()` + `drain()` in-process, sequential steps) and `drivers/inngest.ts` (`toInngestFunction`, `RetryAfterError` / `NonRetriableError` mapping). Step names and job events are identical under both. `JOB_DRIVER` selects.
- **Failure path**: both drivers write exactly one `error` job event through `failure.ts`; `onFailure` must be idempotent. Cancellation is a return value inside a step (instanceof checks fail under Inngest's `StepError`).
- **Progress**: `progress.ts` `createProgressReporter` writes phase/percent to the owning row and job events; `dispatch.ts` claims queued runs up to `MAX_CONCURRENT_RUNS`.
- **State on this branch**: `jobDefinitions` is still empty until T2.11 adds the six jobs (extract-knowledge, build-world, start-run-group, run-simulation, generate-report, run-panel).
<!-- MANUAL:END -->

## Modules and key exports
- `lib/jobs/dispatch.ts` - DispatchOptions, dispatchQueuedRuns
- `lib/jobs/driver.ts` - JobDriver, StepContext, JobSubject, ProgressReporter, JobOutcome, +9
- `lib/jobs/drivers/inline.ts` - InjectedStepFailure, Scheduler, defaultScheduler, InlineDriver
- `lib/jobs/drivers/inngest.ts` - RUN_CANCEL_ON, InngestDriver, THROTTLED_RETRY_AFTER_MS, MAX_PROVIDER_RETRY_AFTER_S, toInngestError, +7
- `lib/jobs/enqueue.ts` - enqueueOrFail, enqueueFailure
- `lib/jobs/events.ts` - JOB_EVENT_SCHEMAS, JobEventMap, JobEventName, JobEvent, eventIds, +3
- `lib/jobs/failure.ts` - JobFailure, JOB_ERROR_MESSAGE_MAX_CHARS, JOB_FAILED_MESSAGE, INVALID_JOB_INPUT_MESSAGE, cutJobMessage, +6
- `lib/jobs/functions/index.ts` - jobDefinitions, createJobEngine, jobRuntime, functions
- `lib/jobs/inngest.ts` - INNGEST_APP_ID, CHECKPOINTING, inngest
- `lib/jobs/progress.ts` - runInStep, currentStepId, ProgressOptions, createProgressReporter, progressFor, +3
- `lib/jobs/runtime.ts` - getJobDriver, resetJobDriver
