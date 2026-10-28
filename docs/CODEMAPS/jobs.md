# Codemap: Jobs

> Generated 2026-10-28 from 1bc6290 by `node scripts/codemaps.mjs`. Do not edit outside the MANUAL block.
> Roots: `lib/jobs` - 20 source files (tests omitted).

## Data flow, entry points, gotchas
<!-- MANUAL:START (kept by scripts/codemaps.mjs; edit freely) -->
- **Entry points**: producers call `getJobDriver()` (`runtime.ts`) and `enqueue` events (`events.ts` schemas; `enqueue.ts` `enqueueOrFail` marks the entity failed if scheduling fails). Consumers are `JobDefinition`s (`driver.ts`) registered in `functions/index.ts`; `app/api/inngest` serves them to Inngest.
- **Two drivers, one contract**: `drivers/inline.ts` (default locally: `kick()` + `drain()` in-process, sequential steps) and `drivers/inngest.ts` (`toInngestFunction`, `RetryAfterError` / `NonRetriableError` mapping). Step names and job events are identical under both. `JOB_DRIVER` selects.
- **Failure path**: both drivers write exactly one `error` job event through `failure.ts`; `onFailure` must be idempotent. Cancellation is a return value inside a step (instanceof checks fail under Inngest's `StepError`).
- **Progress**: `progress.ts` `createProgressReporter` writes phase/percent to the owning row and job events; `dispatch.ts` claims queued runs up to `MAX_CONCURRENT_RUNS`.
- **Jobs**: `functions/index.ts` registers the six jobs (extract-knowledge, build-world, start-run-group, run-simulation, generate-report, run-panel); shared step helpers are in `functions/steps.ts`. `serve-options.ts` builds the `/api/inngest` serve options (unsigned sync off, pinned production origin).
<!-- MANUAL:END -->

## Modules and key exports
- `lib/jobs/control.ts` - cancelGroupJobs, resumeGroupJobs
- `lib/jobs/dispatch.ts` - DispatchOptions, dispatchQueuedRuns
- `lib/jobs/driver.ts` - JobDriver, StepContext, JobSubject, ProgressReporter, JobOutcome, +9
- `lib/jobs/drivers/inline.ts` - InjectedStepFailure, Scheduler, defaultScheduler, InlineDriver
- `lib/jobs/drivers/inngest.ts` - RUN_CANCEL_ON, InngestDriver, THROTTLED_RETRY_AFTER_MS, MAX_PROVIDER_RETRY_AFTER_S, toInngestError, +7
- `lib/jobs/enqueue.ts` - enqueueOrFail, enqueueFailure
- `lib/jobs/events.ts` - JOB_EVENT_SCHEMAS, JobEventMap, JobEventName, JobEvent, eventIds, +3
- `lib/jobs/failure.ts` - JobFailure, JOB_ERROR_MESSAGE_MAX_CHARS, JOB_FAILED_MESSAGE, INVALID_JOB_INPUT_MESSAGE, cutJobMessage, +6
- `lib/jobs/functions/build-world.ts` - buildWorld
- `lib/jobs/functions/extract-knowledge.ts` - extractKnowledge
- `lib/jobs/functions/generate-report.ts` - generateReport
- `lib/jobs/functions/index.ts` - jobDefinitions, createJobEngine, jobRuntime, functions, JobEngine
- `lib/jobs/functions/run-panel.ts` - runPanel
- `lib/jobs/functions/run-simulation.ts` - followUpEvents, runSimulation
- `lib/jobs/functions/start-run-group.ts` - startRunGroup
- `lib/jobs/functions/steps.ts` - JobEngine, JobScope, StepFn, engineStep, engineSteps, +1
- `lib/jobs/inngest.ts` - INNGEST_APP_ID, CHECKPOINTING, inngest
- `lib/jobs/progress.ts` - runInStep, currentStepId, ProgressOptions, createProgressReporter, progressFor, +3
- `lib/jobs/runtime.ts` - getJobDriver, resetJobDriver
- `lib/jobs/serve-options.ts` - inngestServeOptions
