# Platform and Stack for a Long-Running, LLM-Heavy Next.js App on Vercel (state of 18 October 2026)

> **How to read these notes.** Everything was checked on 2026-10-18. Evidence tags: **[docs]** = official documentation fetched that day (the "last updated" date printed on the page is quoted where one exists); **[npm]** = versions, publish dates, dist-tags, engines and peer ranges read straight from registry.npmjs.org (where docs and npm disagree, npm wins); **[local test]** = I ran the code on this machine (Node v24.18.1, npm 11.16.0, Windows 11) in a throwaway project with LLM/HTTP calls faked, so API shapes and behaviour are real but nothing was deployed to Vercel. A [local test] is not a web source, so each one links to the package page of the thing tested. Code blocks are labelled **verified-from-docs**, **verified-by-execution** or **inferred**. Page text reached me through a summarising fetch tool, so numbers that drive decisions were cross-checked on a second page or by execution where possible. Naming changed in 2026: the "Workflow Development Kit" is now the open-source **Workflow SDK** (workflow-sdk.dev) and the hosted product is **Vercel Workflows** (vercel.com/docs/workflows).

## 1. Vercel Functions (Fluid compute): durations, memory, body size, streaming, after()/waitUntil, cron, plan tiers

### Takeaway
With Fluid compute (default for new projects since 23 Apr 2025) every plan gets a 300 s default function duration; the maximum is 300 s on Hobby and 800 s on Pro/Enterprise, with a per-function 1,800 s ceiling still in beta. Request/response bodies are capped at 4.5 MB, streamed responses count against max duration, `after()`/`waitUntil` only extend an invocation up to its `maxDuration`, and Hobby is non-commercial with daily-only cron, so a commercial, minutes-long LLM pipeline needs Pro plus a durable orchestrator rather than one long HTTP function.

### Cited Findings
#### Duration, memory, concurrency
- With Fluid compute, Node.js/Bun/Python functions have: Hobby 300 s default and 300 s max; Pro and Enterprise 300 s default, 800 s max (generally available) and 1,800 s (30 min) "extended maximum" in beta — [Vercel Functions limits](https://vercel.com/docs/functions/limitations) (page last updated 2026-08-24); identical table in [Configuring maximum duration](https://vercel.com/docs/functions/configuring-functions/duration) (2026-08-24).
- Extended 1,800 s must be set per function in code or `vercel.json`; project-level defaults above 800 s are unsupported; supported runtimes are `nodejs22.x`, `nodejs24.x`, Bun 1.x/1.4.x and python3.12-3.14; Secure Compute and Static IPs do not support more than 800 s during the beta — [duration docs](https://vercel.com/docs/functions/configuring-functions/duration).
- A function that exceeds its duration is terminated with 504 `FUNCTION_INVOCATION_TIMEOUT`; the duration "includes time spent processing the request and sending the response, including streamed responses" — [limits](https://vercel.com/docs/functions/limitations).
- Fluid compute is enabled by default for new projects since 23 April 2025; precedence of settings is function code, then `vercel.json`, then dashboard, then Fluid defaults — [Fluid compute](https://vercel.com/docs/fluid-compute) (2026-08-24).
- Memory/CPU: Hobby 2 GB / 1 vCPU (default and max); Pro and Enterprise default 2 GB / 1 vCPU, max 4 GB / 2 vCPU — [limits](https://vercel.com/docs/functions/limitations).
- Bundle: 250 MB uncompressed (500 MB for Python); "Large functions" up to 5 GB are beta and require Fluid compute with Active CPU; concurrency auto-scales to 30,000 (Hobby and Pro) or 100,000+ (Enterprise); 1,024 file descriptors are shared across concurrent executions — [limits](https://vercel.com/docs/functions/limitations).
- Fluid "optimized concurrency" lets several invocations share one instance; uncaught exceptions/unhandled rejections are logged and in-flight requests finish before the process stops; bytecode caching applies to production only — [Fluid compute](https://vercel.com/docs/fluid-compute).
- For long requests over HTTP/2 Vercel sends connection-level PING frames while idle; HTTP/1.1 clients and intermediaries can still drop idle connections, so stream progress or heartbeat data — [duration docs](https://vercel.com/docs/functions/configuring-functions/duration).
- Vercel's own pointer for "workloads that require unlimited execution time" is Vercel Workflows — [limits](https://vercel.com/docs/functions/limitations).
- Node.js on Vercel: 24.x (default) and 22.x only; only majors are selectable and patch updates roll out automatically; `engines.node` in package.json overrides the dashboard; the page's related links include a changelog titled "Node.js 20 is being deprecated on October 1, 2026" — [Supported Node.js versions](https://vercel.com/docs/functions/runtimes/node-js/node-js-versions).

#### Setting maxDuration in Next.js
- App Router: a named `maxDuration` export from the route file. Next.js documents it as a route-segment config usable in `layout`, `page` and `route` files (for Server Actions set it at page level) — [Vercel duration docs](https://vercel.com/docs/functions/configuring-functions/duration), [Next.js maxDuration](https://nextjs.org/docs/app/api-reference/file-conventions/route-segment-config/maxDuration).
- Project defaults: `vercel.json` `functions` globs (e.g. `app/api/**/*`) or the dashboard "Default Max Duration" — [duration docs](https://vercel.com/docs/functions/configuring-functions/duration).

Snippet 1, **verified-from-docs** (the `maxDuration` export also built fine with Cache Components on, see section 7):
```ts
// app/api/long-task/route.ts
export const maxDuration = 800; // Pro/Enterprise max; Hobby max is 300; 1800 = beta, per function only

export async function POST(request: Request) {
  return Response.json({ ok: true });
}
```

#### Body size
- Max request or response body for a function is 4.5 MB, otherwise 413 `FUNCTION_PAYLOAD_TOO_LARGE` — [limits](https://vercel.com/docs/functions/limitations).
- Vercel's guidance for larger files: upload from the browser straight to Vercel Blob (`upload()` from `@vercel/blob/client` plus a server route calling `handleUpload()` that authenticates the user and issues a token); the page states no maximum client-upload size, and `onUploadCompleted` does not fire on localhost — [Vercel KB: bypass the 4.5 MB limit](https://vercel.com/kb/guide/how-to-bypass-vercel-body-size-limit-serverless-functions).

#### Streaming
- Node.js route handlers can stream; Vercel recommends the AI SDK for LLM streaming; maximum duration is configurable so streams can run longer; the page's related links include a changelog titled "Streaming now enabled by default for all Node.js Vercel Functions" — [Streaming](https://vercel.com/docs/functions/streaming-functions) (2026-09-01).
- Edge runtime only: must begin responding within 25 s and may stream up to 300 s — [limits](https://vercel.com/docs/functions/limitations). Cache Components (default in new Next.js 16.4 apps) requires the Node.js runtime and rejects the `runtime` route config — [cacheComponents docs](https://nextjs.org/docs/app/api-reference/config/next-config-js/cacheComponents).

#### after() and waitUntil
- `after()` (from `next/server`) is stable since Next.js 15.1.0; it schedules work after the response (or prerender) finishes, runs "for the platform's default or configured max duration of your route", still runs if the response errored or `notFound`/`redirect` was called, and works in Server Components, Server Functions, Route Handlers and Proxy; `cookies()`/`headers()` can be read inside the callback in Route Handlers and Server Functions but not in Server Components — [Next.js after()](https://nextjs.org/docs/app/api-reference/functions/after) (2026-09-16).
- On Vercel `after()` is implemented with `waitUntil(promise)`, which extends the invocation until the promise settles — [after() docs](https://nextjs.org/docs/app/api-reference/functions/after). Vercel says to prefer `after()` on Next.js >= 15.1; promises given to `waitUntil` "have the same timeout as the function itself. If the function times out, the promises will be cancelled" — [@vercel/functions reference](https://vercel.com/docs/functions/functions-api-reference/vercel-functions-package) (2026-09-03).
- `getDeadline()` from `@vercel/functions` returns the invocation deadline as a `Date` (covers request processing and `waitUntil` work); `attachDatabasePool(pool)` should be called right after creating a `pg`-style pool so idle clients are released before the function suspends — [@vercel/functions reference](https://vercel.com/docs/functions/functions-api-reference/vercel-functions-package).

Snippet 2, **verified-from-docs**:
```ts
// app/api/hello/route.ts
import { after } from 'next/server';

export async function GET(request: Request) {
  const response = new Response('ok');
  after(async () => {            // runs after the response is sent, bounded by maxDuration
    await fetch('https://analytics.example.com/log');
  });
  return response;
}
```

#### Cron
- Limits: 100 cron jobs per project on every plan. Hobby: once per day minimum, precision per hour (±59 min), more frequent expressions fail the deployment. Pro and Enterprise: once per minute, per-minute precision — [Cron usage and pricing](https://vercel.com/docs/cron-jobs/usage-and-pricing) (2026-07-15).
- Mechanics: Vercel sends an HTTP GET to the project's production deployment URL at the configured `path`; user agent `vercel-cron/1.0`; header `x-vercel-cron-schedule`; expressions are UTC, no `MON`/`JAN` names, day-of-month and day-of-week cannot both be set — [Cron Jobs](https://vercel.com/docs/cron-jobs) (2026-09-16).
- A `CRON_SECRET` project env var is sent as `Authorization: Bearer <secret>`; duration limits equal normal function limits; failed invocations are not retried; delivery is best effort and a run can occasionally be missed or delivered twice; redirects are not followed; no local cron under `next dev`/`vercel dev`; overlapping runs need your own lock — [Managing Cron Jobs](https://vercel.com/docs/cron-jobs/manage-cron-jobs) (2026-08-11).

Snippet 3, **verified-from-docs**:
```ts
// vercel.json -> { "crons": [{ "path": "/api/cron/tick", "schedule": "*/5 * * * *" }] }
// app/api/cron/tick/route.ts
export function GET(request: Request) {
  const auth = request.headers.get('authorization');
  if (!process.env.CRON_SECRET || auth !== `Bearer ${process.env.CRON_SECRET}`) {
    return new Response('Unauthorized', { status: 401 });
  }
  return Response.json({ success: true });
}
```

#### Plan tiers and billing
- Hobby is free and "restricts users to non-commercial, personal use only" (fair-use guidelines). Hobby includes 4 Active-CPU hours, 360 GB-hrs provisioned memory, 1,000,000 invocations, 50,000 Workflow events and 1 GB Workflow data written per month; 100 deployments/day versus 6,000 on Pro; a Pro developer seat costs $20 per user per month — [Hobby plan](https://vercel.com/docs/plans/hobby) (2026-09-14).
- Fluid billing: Active CPU is billed only while code runs and "not during I/O operations (database queries, like AI model calls)"; Provisioned Memory keeps billing while requests wait on I/O; Pro usage is on demand against a monthly Pro usage credit; invocations are $0.60 per million; iad1 rates are $0.128 per Active-CPU hour and $0.0106 per GB-hour — [Fluid compute pricing](https://vercel.com/docs/functions/usage-and-pricing) (2026-06-16).

### Inferences
- One HTTP-invoked function cannot host a pipeline longer than 800 s (300 s on Hobby), and `after()`/`waitUntil` share that same cap, so neither is a durable background mechanism; anything longer must be split across invocations by an orchestrator (Vercel Workflows, Inngest, Trigger.dev or a queue).
- Because Active CPU pauses during I/O, a function that mostly waits on LLM responses is cheap on CPU but still accrues provisioned-memory cost for the whole wait; Fluid in-instance concurrency spreads that cost across simultaneous requests.
- Commercial use requires Pro. Hobby's once-a-day, ±59-minute cron cannot poll, so use Pro cron or a Workflows `sleep` loop for scheduling.
- Documents above 4.5 MB must bypass functions (Blob client upload or storage-provider signed upload); ingestion then reads the file from storage inside a background step.
- Use `getDeadline()` when chunking work inside one invocation so the loop can checkpoint and re-enqueue before the platform kills the function.

### Gaps
- The monthly Pro usage-credit amount, Pro base price beyond the $20 seat, and Vercel Blob size limits/pricing were not retrieved.
- Vercel Queues (the substrate under Workflows; `@vercel/queue` is 0.8.0 on npm and a changelog title on the Fluid pricing page reads "Vercel Queues now in public beta") was not researched, so its GA status is unknown.
- The docs state the 25 s first-byte rule only for the Edge runtime; behaviour for the Node runtime is not stated.

## 2. Vercel Workflows / Workflow SDK ("use workflow", "use step"): status, Next.js integration, retries, progress, limits, pricing

### Takeaway
Generally available since 16 April 2026; `workflow` 5.2.2 is the stable `latest` on npm (13 Oct 2026) and ran end to end in my local Next.js 16.4.2 test, so it is production-grade for TypeScript on Vercel, while the Python SDK, the QuickJS VM, dynamic workflows and 30-minute steps remain beta/experimental. Hobby includes 50,000 events/month, Pro is pay-as-you-go ($0.02 per 1,000 events), and there is no built-in concurrency/throttle control, so LLM fan-out limits must be enforced in your own code.

### Cited Findings
#### Status, versions, architecture
- "Vercel Workflows is generally available on April 16" (2026). The `workflow` npm package went stable at GA after 75+ beta releases; since the October 2025 beta it processed 100M+ runs and 500M+ steps for 1,500+ customers; the Python SDK was still beta; Workflows 5 was then described as upcoming ("install `workflow@beta`") — [Vercel blog: A new programming model for durable execution](https://vercel.com/blog/a-new-programming-model-for-durable-execution).
- npm today: `workflow` latest **5.2.2** (2026-10-13; dist-tags `beta` 5.0.0-beta.58, `previous` 4.8.13); `@workflow/next` 5.0.5 (peer `next >13`); `@workflow/vitest` 5.0.5 (peers `vitest >=3.1.0`, `vite >=6`); `@workflow/world-local` 5.1.1; `@workflow/world-postgres` 5.0.4; `@workflow/ai` 5.0.3 (peers `ai ^6`, `workflow ^5.2.1`); patch releases are frequent (5.2.0 on 8 Oct, 5.2.1 on 12 Oct, 5.2.2 on 13 Oct) — [npm: workflow](https://www.npmjs.com/package/workflow), [npm: @workflow/next](https://www.npmjs.com/package/@workflow/next), [npm: @workflow/ai](https://www.npmjs.com/package/@workflow/ai), [npm: @workflow/vitest](https://www.npmjs.com/package/@workflow/vitest). The blog statement that v5 is "upcoming" is superseded by npm, where 5.x is `latest`.
- v5 notes: QuickJS VM with snapshotting is experimental (`WORKFLOW_VM=quickjs`); stricter workflow sandbox (no `WeakRef`, `FinalizationRegistry`; `Date()` without `new` returns a string); a per-run event cap now fails runs with `MAX_EVENTS_EXCEEDED`; `runStep` removed; `getWorld()` is async; runs created on 4.x keep executing on the deployment that created them — [What is new in v5](https://workflow-sdk.dev/docs/whats-new).
- Architecture: Vercel Functions execute workflow and step code (each step is its own invocation on Fluid compute), Vercel Queues dispatch them, managed persistence stores state and event logs; features listed include sleep/hooks, streams, multi-region, Skew Protection, experimental dynamic workflows. "Worlds" are adapters: managed Vercel World, a Local World for development, a Postgres World reference implementation for self-hosting — [Vercel Workflows docs](https://vercel.com/docs/workflows) (2026-09-04), [Vercel blog](https://vercel.com/blog/a-new-programming-model-for-durable-execution).
- Multi-region: each run is pinned to one region (default: the region of the function that called `start()`, or `start(wf, args, { region })`); needs `workflow` >= 5.0.0-beta.33; 4.x runs always live in `iad1` — [Vercel Workflows docs](https://vercel.com/docs/workflows).

#### Next.js integration, local dev, testing
- `npm i workflow`; wrap the config with `withWorkflow` from `workflow/next`; optional tsconfig plugin `{ "name": "workflow" }`; start runs with `start()` from `workflow/api` (route handler, Server Action or any server code); steps are retried on unhandled errors and `FatalError` skips retries; dev loop is `npm run dev`, UI `npx workflow web`, CLI `npx workflow inspect runs`; if the app has `proxy.ts`, exclude `.well-known/workflow/` from its matcher (symptom: `[local world] Queue operation failed`); Turborepo should cache `app/.well-known/workflow/**`; the page states no minimum Next.js version — [Workflow SDK: Next.js getting started](https://workflow-sdk.dev/docs/getting-started/next).
- Local World stores data in `.workflow-data/` (env `WORKFLOW_LOCAL_DATA_DIR`) and processes steps synchronously for dev/tests; the Postgres World default `queueConcurrency` is 50 (`WORKFLOW_POSTGRES_WORKER_CONCURRENCY`) — [Workflow SDK docs dump](https://workflow-sdk.dev/llms.txt) (Worlds and Configuration pages).
- Testing: step functions can be unit-tested as plain functions (`"use step"` is a no-op without the compiler); integration tests use `@workflow/vitest` (the `workflow()` Vite plugin gives each test worker a fresh Local World; use `start()` then `await run.returnValue`; keep `@workflow/vitest` on the same major as `workflow`) — [Workflow SDK docs dump, Testing page, lastUpdated 2026-10-13](https://workflow-sdk.dev/llms.txt).

#### Retries, errors, progress
- A step retries up to 3 times (4 attempts) on any uncaught error; `fn.maxRetries = N` after the declaration changes that (0 = run once); `throw new FatalError(msg)` stops retrying; `throw new RetryableError(msg, { retryAfter: "1m" | ms | Date })` delays the retry; `getStepMetadata().attempt` gives the attempt number; no default backoff is described; a saga/rollback pattern is documented — [Errors and retrying](https://workflow-sdk.dev/docs/foundations/errors-and-retries).
- Progress: write from a step with `getWritable<T>().getWriter()` ("Streams cannot be used directly in workflow context"); read with `run.readable` after `start()` or `getRun(runId).getReadable({ namespace, startIndex })` (negative `startIndex` reads from the end); writes flush immediately unless `streamFlushIntervalMs` is set; in v5 `await run.returnValue` long-polls until the run is terminal — [Streaming](https://workflow-sdk.dev/docs/foundations/streaming), [What is new in v5](https://workflow-sdk.dev/docs/whats-new).

#### Limits and pricing
- Billing resources: Workflow Events ($0.02 per 1K; Hobby includes 50,000/month), Workflow Data Written ($0.50/GB; Hobby 1 GB), Workflow Data Retained ($0.50/GB-month; not available on Hobby); Pro usage is billed on demand; a normal step produces three events (`step_created`, `step_started`, `step_completed`) plus `step_retrying` per retry; function compute and Vercel Queues are billed separately at standard rates — [Workflow pricing and limits](https://vercel.com/docs/workflows/pricing) (2026-09-16).
- Retention after a run completes: Hobby 1 day, Pro 7 days, Enterprise 30 days — [pricing](https://vercel.com/docs/workflows/pricing).
- Limits: 25,000 events per run; 10,000 steps per run; 50 MB max payload per run/step/hook input or output; 2 GB entity storage per run; a replay attempt over 240 s may abort the run; no maximum run or sleep duration; individual step runtime = Vercel Functions limits; 1,000 run creations/s; 200 event creations/s per run; stream chunks 10 MB and 1,000 chunks/s; request rate limits per minute Hobby 50,000 / Pro 500,000 / Enterprise 2,500,000 (excess requests retry with backoff and do not fail the run); runs above 2,000 events or 1 GB replay slowly, so split into child workflows or batch items per step — [pricing](https://vercel.com/docs/workflows/pricing).
- Steps can run up to 30 minutes on Pro/Enterprise only after setting env `VERCEL_ENABLE_WORKFLOW_EXTENDED_MAX_DURATION=1` and redeploying (beta, needs Fluid compute; Hobby stays at 300 s) — [Vercel changelog, 24 Jul 2026](https://vercel.com/changelog/workflow-steps-now-support-extended-function-durations).
- Run inputs, outputs and errors are readable in decrypted form by team owners; a "Workflow Run Data Viewer" extended permission grants non-owners access — [Vercel Workflows docs](https://vercel.com/docs/workflows).
- No function-level concurrency/throttle/debounce feature: the vendor's own comparison table says "No direct function-level analog; enforce limits inside steps or debounce at the publisher before start()" and suggests bounded `Promise.all`/`p-limit`. The GA blog said native concurrency controls (a lock primitive) were planned for Workflows 5; I found no such API in the v5 docs — [Workflow SDK docs dump, comparison pages](https://workflow-sdk.dev/llms.txt), [Vercel blog](https://vercel.com/blog/a-new-programming-model-for-durable-execution).

#### Local execution test (workflow 5.2.2 + Next.js 16.4.2 scaffold, Cache Components on)
- [local test] `next build` compiled the workflows ("20 steps, 1 workflow") and exposed `/.well-known/workflow/v1/flow` and `/.well-known/workflow/v1/webhook/[token]`. With `next start` and the Local World, `POST /api/run` returned a `runId`; the SSE route streamed five progress events (plan, draft:intro, draft:outro, draft:body on attempt 2, assemble) so parallel steps report out of order; the `body` step failed once with `RetryableError` and succeeded on its retry; `sleep("2s")` elapsed; `GET /api/result/:id` returned `{"status":"completed","result":{"topic":"parallel worlds","words":9}}` — package: [workflow](https://www.npmjs.com/package/workflow).

Snippet 4, **verified-by-execution** (workflow file, part 1):
```ts
// workflows/demo.ts
import { sleep, getWritable, getStepMetadata, RetryableError } from "workflow";

type Progress = { step: string; pct: number; note?: string };

export async function simulateWorkflow(input: { topic: string }) {
  "use workflow";
  const outline = await planStep(input.topic);
  const drafts = await Promise.all(
    outline.sections.map((s, i) => draftStep(s, i, outline.sections.length)),
  );
  await sleep("2s");                       // durable timer, no compute while sleeping
  const report = await assembleStep(drafts);
  return { topic: input.topic, words: report.words };
}

async function emit(p: Progress) {         // helper, only called from inside steps
  const w = getWritable<Progress>().getWriter();
  await w.write(p);
  w.releaseLock();
}
```

Snippet 5, **verified-by-execution** (steps with retry):
```ts
async function planStep(topic: string) {
  "use step";
  await emit({ step: "plan", pct: 10, note: topic });
  return { sections: ["intro", "body", "outro"] };
}

async function draftStep(section: string, i: number, n: number) {
  "use step";
  const { attempt } = getStepMetadata();
  if (section === "body" && attempt < 2) {   // demo: first attempt fails, retry after 1 s
    throw new RetryableError("simulated flaky LLM call", { retryAfter: "1s" });
  }
  await emit({ step: `draft:${section}`, pct: 10 + Math.round(((i + 1) / n) * 70), note: `attempt ${attempt}` });
  return `text for ${section}`;
}
draftStep.maxRetries = 4;                    // default is 3 retries (4 attempts)

async function assembleStep(chunks: string[]) {
  "use step";
  await emit({ step: "assemble", pct: 100 });
  return { words: chunks.join(" ").split(/\s+/).length };
}
```

Snippet 6, **verified-by-execution** (config plus start and result routes):
```ts
// next.config.ts
import { withWorkflow } from "workflow/next";
export default withWorkflow(nextConfig);     // nextConfig = your NextConfig object

// app/api/run/route.ts
import { start } from "workflow/api";
import { simulateWorkflow } from "@/workflows/demo";
export const maxDuration = 300;
export async function POST(request: Request) {
  const { topic } = (await request.json()) as { topic: string };
  const run = await start(simulateWorkflow, [{ topic }]);
  return Response.json({ runId: run.runId });
}

// app/api/result/[runId]/route.ts
import { getRun } from "workflow/api";
export async function GET(_req: Request, { params }: { params: Promise<{ runId: string }> }) {
  const run = getRun((await params).runId);
  const status = await run.status;
  return Response.json({ status, result: status === "completed" ? await run.returnValue : null });
}
```

Snippet 7, **verified-by-execution** (Server-Sent Events progress route; the docs only show the raw `getReadable()`, the SSE framing is mine):
```ts
// app/api/progress/[runId]/route.ts
import { getRun } from "workflow/api";

export async function GET(_req: Request, { params }: { params: Promise<{ runId: string }> }) {
  const { runId } = await params;
  const encoder = new TextEncoder();
  const sse = getRun(runId)
    .getReadable<{ step: string; pct: number }>()
    .pipeThrough(new TransformStream({
      transform(chunk, controller) {
        controller.enqueue(encoder.encode(`data: ${JSON.stringify(chunk)}\n\n`));
      },
    }));
  return new Response(sse, { headers: { "Content-Type": "text/event-stream", "Cache-Control": "no-cache" } });
}
```

Snippet 8, **verified-from-docs** (integration-test config):
```ts
// vitest.integration.config.ts
import { defineConfig } from "vitest/config";
import { workflow } from "@workflow/vitest";

export default defineConfig({
  plugins: [workflow()],
  test: { include: ["**/*.integration.test.ts"], testTimeout: 60_000 },
});
// in a test: const run = await start(calculateWorkflow, [2, 7]); expect(await run.returnValue)...
```

### Inferences
- Production readiness: yes for TypeScript on Vercel (GA, stable 5.x, executed here), but pin exact versions because patch releases land every few days, and note `@workflow/ai@5.0.3` still peers on `ai@^6` while AI SDK is on 7; keep LLM calls in plain steps calling `generateText` instead of using `@workflow/ai` until that peer range moves (`@ai-sdk/workflow` 2.0.75 exists, see section 6, but was not tested).
- Cost model (my estimate): a step is about 3 events, about $0.00006 at the Pro rate, so a 300-step run is roughly 900 events or $0.018 before function compute; the Hobby allowance of 50,000 events is roughly 16,000 steps per month (run-level, sleep and hook events add a little more).
- Design rules implied by the limits: keep each LLM call and its prompt/response inside one step; pass IDs, not documents, between steps; stay under about 2,000 events per run by batching items per step or using child runs; do every non-deterministic or I/O action (Date, random, fetch, DB, LLM) in steps.
- With no native concurrency control, cap parallel LLM calls with `p-limit` inside a step or by chunking `Promise.all`, and handle provider 429s with `RetryableError` and `retryAfter`; a shared limiter (DB or Redis token bucket) would be needed to cap provider-wide concurrency across runs.
- Hobby retention is 1 day, so write the business result to your own database in the final step rather than relying on `run.returnValue` later.

### Gaps
- The minimum supported Next.js version for `@workflow/next` is not stated (npm peer is `next >13`; only Next.js 16.4.2 was tested).
- Whether a lock/concurrency primitive shipped after the GA announcement is unknown (none found in the docs).
- No official statement found on setting `maxDuration` per generated workflow route; a design note inside the docs dump says builders emit `maxDuration: 'max'`, resolved per plan to at most 800 s, which I treat as secondary.
- Vercel Queues GA status and Python SDK maturity beyond "beta" were not researched.

## 3. Inngest (TypeScript SDK v4): Next.js App Router, step semantics, Vercel maxDuration, flow control, free tier, Marketplace

### Takeaway
`inngest` 4.24.0 (SDK v4) is the current npm release. It is served from one App Router route (`serve()` from `inngest/next`) and calls your Vercel function per step (or per batch of steps with checkpointing, which is on by default in v4), so on Vercel you must set `maxDuration` on the route and `checkpointing.maxRuntime` below it, and no single step may outlive the host timeout. It has first-class concurrency, throttle and rate-limit controls that Vercel Workflows lacks, a free plan of 50,000 executions/month with 5 concurrent steps, and a native Vercel Marketplace integration.

### Cited Findings
#### Versions and quick start
- npm: `inngest` latest **4.24.0** (2026-10-14, engines `node >=20`); `inngest-cli` 1.46.0 (2026-10-06); `@inngest/ai` 0.1.8 — [npm: inngest](https://www.npmjs.com/package/inngest), [npm: inngest-cli](https://www.npmjs.com/package/inngest-cli).
- Quick start: `npm install inngest`; run the Dev Server with `npx inngest-cli@latest dev` (UI at http://localhost:8288); start the app with `INNGEST_DEV=1 npm run dev` (needed in v4); client `new Inngest({ id })`; route `src/app/api/inngest/route.ts` exports `{ GET, POST, PUT } = serve({ client, functions })` from `inngest/next`; v4 puts the trigger inside the options object as `triggers`; send events with `inngest.send({ name, data })` — [Inngest Next.js quick start](https://www.inngest.com/docs/getting-started/nextjs-quick-start).
- v3 to v4 breaking changes: `createFunction` second-argument triggers removed; serve options (`baseUrl`, `fetch`, `signingKey`) moved to the client; `serveHost` renamed `serveOrigin` (env `INNGEST_SERVE_ORIGIN`); default mode is `cloud` so local dev needs `isDev: true` or `INNGEST_DEV=1`; `schemas`/`EventSchemas` removed in favour of `eventType()`/`staticSchema()`; middleware rewritten; `Promise.race` over steps now waits for all steps to settle (use `group.parallel()`); string IDs in `step.invoke()` removed; checkpointing enabled by default — [v3 to v4 migration](https://www.inngest.com/docs/reference/typescript/v4/migrations/v3-to-v4).

#### Step timeouts versus Vercel maxDuration
- Inngest invokes your endpoint over HTTP and memoizes each completed `step.run` result. With checkpointing (default in v4) the SDK executes consecutive steps in one request and reports progress as each step completes, falling back to standard per-step orchestration for retries and parallel branches — [Checkpointing](https://www.inngest.com/docs/setup/checkpointing).
- On Vercel: export `maxDuration` from the `/api/inngest` route (docs example `300`); set `checkpointing.maxRuntime` on the client below it (Vercel guide: 20-40% below `maxDuration`; migration guide: 60-80% of the maximum duration; default `0` = unlimited, which is why serverless needs an explicit value); with streaming enabled functions can run beyond `maxDuration` — [Deploy to Vercel](https://www.inngest.com/docs/deploy/vercel), [Checkpointing](https://www.inngest.com/docs/setup/checkpointing).
- Platform limit: "Max step timeout: 2 hours, but a shorter timeout set by your function host takes precedence" — [Inngest usage limits](https://www.inngest.com/docs/usage-limits/inngest). My reading: every individual `step.run` must finish inside the Vercel function limit (300 s Hobby, 800 s Pro by default).

Snippet 9, **verified-from-docs** (client, function, serve route):
```ts
// src/inngest/client.ts
import { Inngest } from "inngest";
export const inngest = new Inngest({ id: "my-app" });

// src/inngest/functions.ts
export const processTask = inngest.createFunction(
  { id: "process-task", triggers: { event: "app/task.created" } },
  async ({ event, step }) => {
    const result = await step.run("handle-task", async () => ({ processed: true, id: event.data.id }));
    await step.sleep("pause", "1s");
    return { message: `Task ${event.data.id} complete`, result };
  }
);

// src/app/api/inngest/route.ts
import { serve } from "inngest/next";
export const { GET, POST, PUT } = serve({ client: inngest, functions: [processTask] });
```

Snippet 10, **verified-from-docs** (Vercel timeout headroom; the 50s/300 values are the docs examples):
```ts
// client: leave headroom below the route's maxDuration
export const inngest = new Inngest({
  id: "my-app",
  checkpointing: { maxRuntime: "50s" },   // docs example for a 60s max duration
});

// src/app/api/inngest/route.ts
export const maxDuration = 300;            // docs example value
```

#### Flow control
- `concurrency` goes in the first (options) argument; a number is shorthand for `{ limit }`; `limit` is the maximum concurrently running steps; `key` is a CEL expression string (per-key limits); `scope` is `fn` (default), `env` or `account` (the latter two require a key); up to two concurrency constraints per function — [Concurrency](https://www.inngest.com/docs/guides/concurrency).
- `throttle: { limit, period, burst, key }` queues excess run starts first-in-first-out (period 1 s to 7 days); rate limiting skips excess events instead; concurrency caps executing steps — [Throttling](https://www.inngest.com/docs/guides/throttling).

Snippet 11, each option **verified-from-docs**, the combination is **inferred**:
```ts
inngest.createFunction(
  {
    id: "draft-section",
    triggers: { event: "doc/section.requested" },
    concurrency: { limit: 5, key: "event.data.accountId" },                    // max 5 steps at once per account
    throttle: { limit: 10, period: "1m", burst: 2, key: "event.data.accountId" }, // max ~10 run starts/min per account
  },
  async ({ step }) => { /* step.run(...) calls to the LLM */ }
);
```

#### Limits, plans, free tier
- Platform limits (all plans): 1,000 steps per run; 4 MiB per step return; 32 MiB function run state; 5,000 events per send call. Plan table: event payload Free 256 KiB / Pro 3 MiB; max run duration including sleeps Free 30 days / Pro 90 days; concurrent steps Free 5 / Pro 100 included; queue depth Free 100,000 / Pro 1 million — [usage limits](https://www.inngest.com/docs/usage-limits/inngest).
- Free plan ($0, no card): 50k executions/month with execution paused at the quota (no metered overage), 5 concurrent steps, 3 workers, 5 seats, 500k events ingested/month, 24-hour trace history. Pro starts at $99/month with 1M executions, 100 concurrent steps (then $25 per additional 25), 7-day trace history; the fetch tool paraphrased the page, so re-check price tiers before budgeting — [Inngest pricing](https://www.inngest.com/pricing).
- Vercel Marketplace: Inngest is a native Vercel integration (CLI `vc i inngest`); install, choose a billing plan and name, connect a Vercel project, and the next deploy syncs the app — [Inngest on the Vercel Marketplace](https://vercel.com/marketplace/inngest), [Inngest blog](https://www.inngest.com/blog/vercel-partner-marketplace). The integration sets `INNGEST_SIGNING_KEY` and `INNGEST_EVENT_KEY` and re-syncs on every deploy; with Deployment Protection on, enable "Protection Bypass for Automation" and paste the secret into the integration settings; `INNGEST_SERVE_ORIGIN` covers custom hostnames — [Deploy to Vercel](https://www.inngest.com/docs/deploy/vercel).
- Conflict: a search result reports the Marketplace listing at up to 50K executions/month versus 100K in the Vercel changelog "Inngest joins the Vercel Marketplace"; Inngest's own pricing page (fetched today) says 50k, so I use 50k — [changelog](https://vercel.com/changelog/inngest-joins-the-vercel-marketplace), [Inngest pricing](https://www.inngest.com/pricing).

### Inferences
- Inngest bills and runs each step as a Vercel function invocation, so Vercel invocation, Active CPU and memory charges apply on top of Inngest executions; Vercel Workflows has the same shape but with Vercel Queues in the middle.
- Choose Inngest over Vercel Workflows when you need per-tenant concurrency, throttling, debounce or batching (Workflows has none); choose Workflows when you want the simplest Vercel-native path with no second vendor. The Workflow SDK docs themselves say "Choose Inngest when an event-bus model fits your architecture and you want built-in flow controls" (vendor-authored comparison) — [Workflow SDK docs dump](https://workflow-sdk.dev/llms.txt).
- The 1,000-step, 4 MiB per-step and 32 MiB per-run limits mean large documents must live in Blob/DB and flow through steps as IDs; large fan-outs should be split into child functions via events.
- On the free plan 5 concurrent steps would throttle any wide LLM fan-out; Pro raises it to 100.

### Gaps
- The Inngest page "Run long jobs on serverless hosts" returned 404, so the exact behaviour when a single step exceeds the Vercel timeout (retry versus failure) is not confirmed; default retry counts were not retrieved.
- Pro-plan prices and tiers come from a paraphrasing fetch tool and were not cross-checked.

## 4. Trigger.dev v4 (alternative to Workflows/Inngest)

### Takeaway
`@trigger.dev/sdk` 4.7.4 (v4 is the "current major version") runs tasks on Trigger.dev's own infrastructure with no execution timeout, so it removes Vercel function limits from the long-running part of the work at the cost of a second deploy target and per-second compute billing.

### Cited Findings
- npm: `@trigger.dev/sdk` latest **4.7.4** (2026-10-14, engines `node >=18.20`; optional peers `ai ^5 || ^6 || >=7.0.0-canary <8`, `zod ^3.25.56 || ^4`, `react`, `@ai-sdk/otel`); a 4.8.0 webhooks prerelease was published 2026-10-15 — [npm: @trigger.dev/sdk](https://www.npmjs.com/package/@trigger.dev/sdk).
- Tasks run on Trigger.dev infrastructure, not inside your serverless functions; "There is no execution timeout" (optional `maxDuration`, minimum 5 s); waitpoints pause a run for minutes or days without compute; retries and idempotency keys are built in; concurrency can be set globally or per tenant; the Realtime API and React hooks stream run status and LLM output to the frontend; AI SDK calls are traced as spans but raw `fetch`/provider SDK calls are not; open source and self-hostable (core Apache-2.0, SDK MIT) — [Trigger.dev introduction](https://trigger.dev/docs/introduction).
- Next.js flow: `npx trigger.dev@latest init` creates `trigger.config.ts` and an example task; define tasks with `task({ id, run })` from `@trigger.dev/sdk`; trigger from a route with `tasks.trigger<typeof myTask>("id", payload)`; deploy with `npx trigger.dev@latest deploy`; needs `TRIGGER_SECRET_KEY`; a Vercel integration deploys tasks automatically and the `syncVercelEnvVars()` build extension copies env vars from Vercel (needs `VERCEL_ACCESS_TOKEN`, `VERCEL_PROJECT_ID`) — [Trigger.dev Next.js guide](https://trigger.dev/docs/guides/frameworks/nextjs).
- Pricing: Free $0 with $5 monthly credit (20 concurrent runs, tasks stop when credit is used); Hobby $10 (50 concurrent); Pro $50 (200+ concurrent); compute per second from Micro (0.25 vCPU / 0.25 GB, $0.0000169) to Large 2x (8 vCPU / 16 GB, $0.00068), default Small 1x (0.5 vCPU / 0.5 GB, $0.0000338); $0.000025 per run; no max run duration — [Trigger.dev pricing](https://trigger.dev/pricing).

### Inferences
- **Fit and trade-offs (my assessment).** Trigger.dev v4 fits best when a single task is genuinely long or heavy (multi-minute LLM jobs, big PDF or OCR processing, headless browsers) because it runs in its own containers with a chosen machine size, so Vercel's 300-800 s function ceiling, 4.5 MB body cap and 250 MB bundle cap stop mattering for the task code, and runs can wait for approvals or external events at no compute cost, with per-tenant queues and React hooks for progress UIs. The trade-offs are a second platform and deploy pipeline (a separate `trigger.dev deploy`, env-var syncing, another dashboard to monitor), per-second compute billing on top of Vercel, an unmeasured queue and cold-start latency, a free tier that simply stops at $5 of credit, and the fact that for I/O-bound LLM work you pay container time while the task idles waiting for the model, whereas Vercel Workflows and Inngest bill almost no CPU while waiting. Pick it only if a single task's runtime or resource profile will not fit a Vercel function; otherwise Workflows (simplest on Vercel) or Inngest (flow control) are lighter.

### Gaps
- A formal GA date for v4, cold-start and queue-latency numbers, and Vercel-specific limits for the Trigger.dev integration were not found.

## 5. Postgres on Vercel: Supabase and Neon, Drizzle ORM and drizzle-kit, PGlite for tests

### Takeaway
Use the transaction-mode pooler at runtime (Supabase port 6543 with `prepare: false`, or Neon's pooled `DATABASE_URL`) and a direct/unpooled URL for migrations; both Supabase and Neon install from the Vercel Marketplace and bill through Vercel. Drizzle's npm `latest` is still 0.45.4 / 0.31.11 while the official docs now install `@rc` (1.0.0-rc.4), which changes the migrations folder layout and one drizzle-kit entry point; PGlite 0.5.10 works as an in-memory Postgres for tests with both lines (executed).

### Cited Findings
#### Supabase
- Connection modes: direct `db.[PROJECT-REF].supabase.co:5432` (IPv6 by default, IPv4 only via a paid add-on; for persistent backends, migrations, `pg_dump`); Supavisor session pooler `aws-[INDEX]-[REGION].pooler.supabase.com:5432` (IPv4 on all plans); Supavisor transaction pooler same host on port **6543** ("Serverless and edge functions", IPv4 on all plans); pooled connections use the user `postgres.[PROJECT-REF]` and the pooler host must be copied from the Connect dialog — [Supabase: Connect to your database](https://supabase.com/docs/guides/database/connecting-to-postgres).
- Transaction mode does not support prepared statements, so set `prepare: false` for Postgres.js and Drizzle; also unsupported there: cursors, session state (`SET`/`RESET`, session advisory locks, `LISTEN`/`NOTIFY`, temp tables) and query pipelining; serverless guidance is to create the client once at module scope, set the pool size to 1, disable prepared statements and set SSL to `require`; Postgres.js defaults to 10 connections per instance — [Supabase: Connect to your database](https://supabase.com/docs/guides/database/connecting-to-postgres).
- Vercel Marketplace install creates a Supabase project and syncs `POSTGRES_URL`, `POSTGRES_PRISMA_URL`, `POSTGRES_URL_NON_POOLING`, `POSTGRES_USER/HOST/PASSWORD/DATABASE`, `SUPABASE_URL`, `SUPABASE_PUBLISHABLE_KEY`, `SUPABASE_SECRET_KEY`, `SUPABASE_JWT_SECRET`, `NEXT_PUBLIC_SUPABASE_URL` and `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY`; usage is billed by Vercel at Supabase prices; the page does not say which string is pooled and does not mention preview branching — [Supabase: Vercel Marketplace](https://supabase.com/docs/guides/integrations/vercel-marketplace).
- Plans (paraphrased by the fetch tool): Free has 500 MB database, 2 active projects, 5 GB egress and "Free projects are paused after 1 week of inactivity"; Pro starts at $25/month with 8 GB disk and $10 compute credit; Micro compute lists 200 pooler / 60 direct connections — [Supabase pricing](https://supabase.com/pricing).
- Drizzle's Supabase page installs `drizzle-orm@rc postgres dotenv` and `drizzle-kit@rc tsx` and shows `postgres(process.env.DATABASE_URL, { prepare: false })` for transaction pool mode — [Drizzle + Supabase](https://orm.drizzle.team/docs/get-started/supabase-new).
- npm: `@supabase/supabase-js` 2.118.0 (engines `node >=22`), `postgres` 3.4.9, `pg` 8.23.1 — [npm: @supabase/supabase-js](https://www.npmjs.com/package/@supabase/supabase-js), [npm: postgres](https://www.npmjs.com/package/postgres), [npm: pg](https://www.npmjs.com/package/pg). `@vercel/postgres` 0.10.0 is deprecated: existing Vercel Postgres databases were migrated to Neon — [npm: @vercel/postgres](https://www.npmjs.com/package/@vercel/postgres).

Snippet 12, `prepare: false` **verified-from-docs**, `max`/`ssl` follow the Supabase serverless guidance:
```ts
// src/db/index.ts
import { drizzle } from "drizzle-orm/postgres-js";
import postgres from "postgres";

// DATABASE_URL = Supavisor transaction-mode string (port 6543, user postgres.<project-ref>)
const client = postgres(process.env.DATABASE_URL!, { prepare: false, max: 1, ssl: "require" });
export const db = drizzle({ client });
```

#### Neon
- `@neondatabase/serverless` latest **1.2.0** (2026-10-01, engines `node >=19`). HTTP `neon()` is "the fastest option for single queries" and one non-interactive transaction; use WebSocket `Pool`/`Client` only for interactive transactions, sessions or `node-postgres` compatibility; since 1.0.0 the function returned by `neon()` works only as a tagged template (use `sql.query(text, params)` for parameter arrays); Node 22+ has a built-in WebSocket, older Node needs `ws` and `neonConfig.webSocketConstructor`; HTTP request/response limit 64 MB; Drizzle uses `drizzle-orm/neon-http` or `drizzle-orm/neon-serverless` (Pool) — [Neon serverless driver](https://neon.com/docs/serverless/serverless-driver), [npm: @neondatabase/serverless](https://www.npmjs.com/package/@neondatabase/serverless).
- Vercel Native Integration steps: Install from the Marketplace, "Create New Neon Account", pick region/plan/name, then Storage > Connect Project and choose environments (optional variable prefix). Variables: `DATABASE_URL` (pooled, PgBouncer), `DATABASE_URL_UNPOOLED` (direct), `PGHOST`, `PGHOST_UNPOOLED`, `PGUSER`, `PGDATABASE`, `PGPASSWORD`, legacy `POSTGRES_*`. "Preview Branching" creates an isolated copy-on-write Neon branch named `preview/<git-branch>` for every Vercel Preview Deployment; billing goes through the Vercel invoice — [Neon Vercel Native Integration](https://neon.com/docs/guides/vercel-native-integration).
- Neon plans (paraphrased by the fetch tool): Free $0 with 100 projects, 10 branches per project, 100 CU-hours per project per month, 1 GB storage per project (20 GB total), scale-to-zero after 5 minutes (cannot be disabled), 6-hour restore window; Launch is pay-as-you-go at $0.106 per CU-hour and $0.35 per GB-month — [Neon plans](https://neon.com/docs/introduction/plans).

Snippet 13, **verified-from-docs**:
```ts
import { neon } from "@neondatabase/serverless";
import { drizzle } from "drizzle-orm/neon-http";

const sql = neon(process.env.DATABASE_URL!);   // pooled URL from the Marketplace integration
export const db = drizzle(sql);
// 1.x: sql`SELECT * FROM posts WHERE id = ${id}`  or  sql.query("... WHERE id = $1", [id])
```

#### Drizzle ORM and drizzle-kit
- npm: `drizzle-orm` latest **0.45.4** (2026-10-08) with dist-tags `rc` 1.0.0-rc.4 and `beta` 1.0.0-beta.22 (a 1.0.0-rc.5 snapshot build was published 2026-09-09); `drizzle-kit` latest **0.31.11** (2026-09-21) with `rc` 1.0.0-rc.4; `drizzle-zod` 0.8.3 (2025-08-06) — [npm: drizzle-orm](https://www.npmjs.com/package/drizzle-orm), [npm: drizzle-kit](https://www.npmjs.com/package/drizzle-kit), [npm: drizzle-zod](https://www.npmjs.com/package/drizzle-zod).
- The official getting-started pages (Supabase, PGlite) now say `npm i drizzle-orm@rc` and `npm i -D drizzle-kit@rc`. The upgrade page shows a "v1.0 at 98%" roadmap badge and no stable version, and lists: install `@rc`, run `npx drizzle-kit up` to convert the old migrations layout, review the breaking-changes list, and migrate Relational Queries v1 to v2. "Folders v3": no `journal.json`, one folder per migration holding `migration.sql` and `snapshot.json`, `drizzle-kit drop` removed, DDL snapshots, commutativity checks across branches — [Drizzle: How to upgrade?](https://orm.drizzle.team/docs/upgrade-v1).
- Commands: `generate` (diff against previous migration folders and write SQL), `migrate` (apply unapplied migrations), `push` ("the best approach for rapid prototyping"), `pull`, `export`. The page names no single production recommendation; it says runtime migrations suit monoliths that migrate during zero-downtime deploys and serverless deployments can run migrations "once in a custom resource during deployment". Programmatic form: `await migrate(db)` from the driver's migrator module — [Drizzle: Migrations](https://orm.drizzle.team/docs/migrations).

Snippet 14, **verified-from-docs** (`drizzle.config.ts`, same in both lines):
```ts
import "dotenv/config";
import { defineConfig } from "drizzle-kit";

export default defineConfig({
  out: "./drizzle",
  schema: "./src/db/schema.ts",
  dialect: "postgresql",
  dbCredentials: { url: process.env.DATABASE_URL! },   // use the direct/unpooled URL for migrate
});
```

#### PGlite
- `@electric-sql/pglite` latest **0.5.10** (2026-10-14; 35 MB unpacked, zero dependencies). Drizzle docs: `drizzle()` for in-memory, `drizzle("path")` for a directory, `drizzle({ client })` with your own `new PGlite()`; the page documents no migrator helper — [Drizzle + PGlite](https://orm.drizzle.team/docs/connect-pglite), [npm: @electric-sql/pglite](https://www.npmjs.com/package/@electric-sql/pglite).
- [local test] both lines work with `new PGlite()` and `drizzle({ client, schema })`: stable (drizzle-orm 0.45.4, drizzle-kit 0.31.11) and RC (1.0.0-rc.4 for both). Schema push: stable `import { pushSchema } from "drizzle-kit/api"` returns `{ hasDataLoss, warnings, statementsToExecute, apply }`; in the RC `drizzle-kit/api` is not exported and `drizzle-kit/api-postgres` returns `{ sqlStatements, hints, apply }`. `drizzle-kit generate` wrote `drizzle/0000_*.sql` plus `meta/_journal.json` (stable) versus `drizzle/<timestamp>_<name>/{migration.sql,snapshot.json}` (RC). `migrate(db, { migrationsFolder: "./drizzle" })` from `drizzle-orm/pglite/migrator` applied both layouts and inserts/selects (including jsonb and timestamps) worked — package: [@electric-sql/pglite](https://www.npmjs.com/package/@electric-sql/pglite).

Snippet 15, **verified-by-execution** (runs your real generated SQL against in-memory Postgres; same code worked on stable and RC):
```ts
// test/db.ts
import { PGlite } from "@electric-sql/pglite";
import { drizzle } from "drizzle-orm/pglite";
import { migrate } from "drizzle-orm/pglite/migrator";
import * as schema from "../src/db/schema";

export async function makeTestDb() {
  const client = new PGlite();                          // in-memory Postgres
  const db = drizzle({ client, schema });
  await migrate(db, { migrationsFolder: "./drizzle" }); // the committed migrations
  return { db, close: () => client.close() };
}
// quick alternative: const { apply } = await pushSchema(schema, db); await apply();
```

### Inferences
- Recommended migration workflow for Vercel deploys (my synthesis, not an official Vercel recipe): author the schema, run `drizzle-kit generate` locally, review and commit the SQL, run `drizzle-kit migrate` against the direct/unpooled URL (`POSTGRES_URL_NON_POOLING` or `DATABASE_URL_UNPOOLED`) in CI or as the first step of the Vercel build command, and give the running app only the pooled URL. Reserve `push` for prototypes. Supabase lists direct connections for migrations and the Neon integration exposes a separate unpooled string, which is the basis for this advice.
- Tests: running the committed migrations in PGlite (snippet 15) exercises the same SQL production gets, which `pushSchema` does not; PGlite is real Postgres compiled to WASM, but extensions, concurrency and pooler behaviour differ from Supabase/Neon, so keep a small suite against a real branch database for pooler-specific behaviour.
- Drizzle line choice: stable 0.45.x is safest for a production launch; 1.0 RC is what the docs now teach and carries Relational Queries v2 plus the new folder layout, so if you start on RC pin an exact version and read the v0-to-v1 breaking-changes page first. Do not mix lines across drizzle-orm and drizzle-kit.
- For preview environments, Neon's per-preview branching is the more automated option; Supabase's Marketplace page documents no equivalent.

### Gaps
- No official Vercel document prescribes where to run Drizzle migrations; connection-count limits for Neon Free and Supabase Free pooling were not retrieved; the date of Drizzle 1.0 stable is unknown; `drizzle-zod` has no stable release since 2025-08 (a beta tag exists), so check its status before relying on it; Neon and Supabase plan tables are paraphrased by the fetch tool.

## 6. Vercel AI SDK 7 and Anthropic: structured output, model IDs, caching, provider abstraction, mocks, streaming

### Takeaway
AI SDK is on **major 7** (`ai` 7.0.143, Node 22+, ESM-only, Zod ^3.25.76 or ^4.1.8). Structured output is `generateText`/`streamText` with `output: Output.object({ schema })` and the typed value on `result.output`; `generateObject` still exists but is marked `@deprecated` in the 7.0.143 typings. `@ai-sdk/anthropic` 4.0.82 takes `anthropic("claude-haiku-5-5" | "claude-sonnet-5-5" | "claude-opus-5-5")`, uses native JSON-schema output on `claude-sonnet-5-5` and `claude-opus-5-5` (Haiku 5.5 is not named in the docs), and supports prompt caching through `providerOptions.anthropic.cacheControl`; tests use `MockLanguageModelV4` from `ai/test`.

### Cited Findings
#### Versions and requirements
- npm (2026-10-16 unless noted): `ai` **7.0.143** (tags `beta` 7.0.0-beta.187, `canary` 7.0.0-canary.176, `ai-v5` 5.0.277; the 6.x line is still patched, 6.0.309); `@ai-sdk/anthropic` **4.0.82** (v6 line 3.0.133); `@ai-sdk/openai` 4.0.96; `@ai-sdk/react` 4.0.147 (peer react `^18 || ~19.0.1 || ~19.1.2 || ^19.2.1`); `@ai-sdk/gateway` 4.0.116; `@openrouter/ai-sdk-provider` 3.1.0 (2026-09-19, peers `ai ^7`); `@ai-sdk/workflow` 2.0.75; `@ai-sdk/otel` 1.0.143; `@ai-sdk/openai-compatible` 3.0.71; `@anthropic-ai/sdk` 0.135.0. The core packages declare `engines.node >=22` and peer `zod ^3.25.76 || ^4.1.8` — [npm: ai](https://www.npmjs.com/package/ai), [npm: @ai-sdk/anthropic](https://www.npmjs.com/package/@ai-sdk/anthropic), [npm: @openrouter/ai-sdk-provider](https://www.npmjs.com/package/@openrouter/ai-sdk-provider).
- AI SDK 7 was reported stable on 25 June 2026 (one outlet says 26 June) by secondary sources; the official launch post was not opened — [Vercel on X](https://x.com/vercel/status/2070155382488764566), [AI Insiders](https://aiinsiders.net/article/vercel-ships-ai-sdk-7-with-unified-telemetry-and-durable). The official 6-to-7 migration guide states: Node.js 22+ required (tested on 22, 24, 26; Node 18/20 dropped), all packages ESM-only, `system` renamed `instructions`, `stepCountIs` renamed `isStepCount`, `onFinish`/`onStepFinish` renamed `onEnd`/`onStepEnd`, `experimental_output` removed in favour of `output`, usage now totals all steps, OpenTelemetry moved to `@ai-sdk/otel`, system messages inside `messages` are rejected unless `allowSystemInMessages: true`, codemod `npx @ai-sdk/codemod v7` — [Migration guide 6 to 7](https://ai-sdk.dev/docs/migration-guides/migration-guide-7-0).

#### Structured output with Zod
- Structured output goes through the `output` property on `generateText` and `streamText`: `Output.text()` (default), `Output.object({ schema })`, `Output.array({ element, minItems, maxItems })`, `Output.choice({ options })`, `Output.json()`; schemas can be Zod, Valibot or JSON schema; read `result.output` (a getter that can throw); streaming exposes `partialOutputStream` and, for arrays, `elementStream` (partial output is not schema-validated); with tools, producing the output counts as a step so set `stopWhen: isStepCount(5)`; errors are `NoObjectGeneratedError` (parse/validation failure; keeps `text`, `response`, `usage`, `cause`) and `NoOutputGeneratedError` — [Generating structured data](https://ai-sdk.dev/docs/ai-sdk-core/generating-structured-data).
- `generateObject` and `streamObject` are still exported from `ai@7.0.143` but the typings carry `@deprecated Use generateText with an output setting instead.` [local test: inspected `node_modules/ai/dist/index.d.ts` and `typeof generateObject === "function"`] — package: [ai](https://www.npmjs.com/package/ai).

#### Anthropic provider and model IDs
- Import `anthropic` from `@ai-sdk/anthropic`; IDs listed include `claude-haiku-5-5`, `claude-sonnet-5-5`, `claude-opus-5-5`, `claude-opus-5`, `claude-sonnet-5`, `claude-fable-5-1`, `claude-fable-5`, `claude-opus-4-8`, `claude-sonnet-4-6`, `claude-haiku-4-5`; "You can also pass any available provider model ID as a string"; env var `ANTHROPIC_API_KEY` (alternatively `ANTHROPIC_AUTH_TOKEN`) — [AI SDK: Anthropic provider](https://ai-sdk.dev/providers/ai-sdk-providers/anthropic).
- Thinking: `claude-sonnet-5-5`, `claude-opus-5-5`, `claude-fable-5`, `claude-fable-5-1` always use adaptive thinking and the provider drops `thinking: { type: "disabled" }` with a warning; adaptive thinking takes `effort` of `low | medium | high | xhigh | max`; on Opus 4.7+ reasoning text needs `display: "summarized"` — [AI SDK: Anthropic provider](https://ai-sdk.dev/providers/ai-sdk-providers/anthropic). Conflict to check: Anthropic's overview labels Opus 5.5 "Adaptive (always on)" but Sonnet 5.5 and Haiku 5.5 only "Adaptive", with default effort high for Sonnet 5.5 and medium for Haiku 5.5 and Opus 5.5 — [Anthropic models overview](https://platform.claude.com/docs/en/about-claude/models/overview).
- Structured output modes: `structuredOutputMode` is `"outputFormat"` (native `output_format`), `"jsonTool"`, or `"auto"` (default); for `claude-sonnet-5-5`, `claude-opus-5-5` and `claude-fable-5-1` auto uses native output through `output_config.format`, and `"jsonTool"` falls back with a warning because those models reject forced tool use — [AI SDK: Anthropic provider](https://ai-sdk.dev/providers/ai-sdk-providers/anthropic).
- Model facts: all three have a 1M-token context window and 128K max output; API IDs `claude-haiku-5-5`, `claude-sonnet-5-5`, `claude-opus-5-5`; price per million tokens input/output: Opus 5.5 $4/$20, Sonnet 5.5 $2/$10, Haiku 5.5 from $0.10/$0.50 (rises to $0.50/$2.50 for prompts over 100,000 tokens); Batch API 50% off; retirement "not sooner than" 22 Sep 2027 (Opus 5.5), 28 Sep 2027 (Sonnet 5.5), 7 Oct 2027 (Haiku 5.5); knowledge cutoff Jun 2026 — [Anthropic models overview](https://platform.claude.com/docs/en/about-claude/models/overview), [Anthropic prompt caching pricing table](https://platform.claude.com/docs/en/build-with-claude/prompt-caching).

#### Prompt caching
- AI SDK: add `providerOptions.anthropic.cacheControl = { type: "ephemeral" }` on a message part (or `ttl: "1h"` for the one-hour TTL; `5m` is the default); cache counts appear at `result.usage.inputTokenDetails.cacheReadTokens` and `.cacheWriteTokens` — [AI SDK: Anthropic provider](https://ai-sdk.dev/providers/ai-sdk-providers/anthropic).
- Anthropic: minimum cacheable prompt is **512 tokens** for Claude Haiku 5.5, Sonnet 5.5 and Opus 5.5 (the AI SDK page still lists older, larger minimums for 4.x models); 5-minute writes cost 1.25x base input, 1-hour writes 2x, reads 0.1x (0.05x on Opus 5.5 and Sonnet 5.5); up to 4 cache breakpoints; prefix order is tools, then system, then messages; the lookback window is 20 blocks; usage fields `cache_creation_input_tokens`, `cache_read_input_tokens`, `input_tokens` — [Anthropic prompt caching](https://platform.claude.com/docs/en/build-with-claude/prompt-caching).
- [local test] with a fake `fetch` the provider produced for `generateText` with `claude-sonnet-5-5`: `max_tokens: 128000` when none is set, `output_config.format = { type: "json_schema", schema: { ..., additionalProperties: false } }` for `Output.object`, a `system` array whose block carries `cache_control: { type: "ephemeral", ttl: "1h" }` when `instructions` is a system message with `providerOptions`, and a `cache_control` on a user text part when set there; the faked usage mapped to `inputTokenDetails = { noCacheTokens, cacheReadTokens, cacheWriteTokens }` — package: [@ai-sdk/anthropic](https://www.npmjs.com/package/@ai-sdk/anthropic).

Snippet 16, request shape **verified-by-execution** (the `maxOutputTokens` line is **inferred** from the observed 128000 default):
```ts
import { generateText, Output } from "ai";
import { anthropic } from "@ai-sdk/anthropic";
import { z } from "zod";

const Analysis = z.object({ title: z.string(), score: z.number() });

const { output, usage } = await generateText({
  model: anthropic("claude-sonnet-5-5"),
  maxOutputTokens: 4000,                      // otherwise max_tokens defaults to 128000
  instructions: {                             // v7 name for `system`
    role: "system",
    content: LONG_STABLE_INSTRUCTIONS,        // must exceed 512 tokens to be cacheable
    providerOptions: { anthropic: { cacheControl: { type: "ephemeral", ttl: "1h" } } },
  },
  output: Output.object({ schema: Analysis }),
  prompt: documentText,
});
// output: { title, score } ; usage.inputTokenDetails.cacheReadTokens / cacheWriteTokens
```

#### Mocks, streaming helpers, provider abstraction
- Test helpers import from `ai/test`; the current mock classes are `MockLanguageModelV4` (and `MockEmbeddingModelV4`); `mockId`, `mockValues` and `simulateReadableStream` (the last is imported from `ai`); `doGenerate` returns `content` parts, `finishReason: { unified, raw }`, `usage` with `inputTokens { total, noCache, cacheRead, cacheWrite }` and `outputTokens { total, text, reasoning }`, and `warnings`; `doStream` returns a `stream` of `text-start`, `text-delta`, `text-end` and `finish` chunks — [AI SDK: Testing](https://ai-sdk.dev/docs/ai-sdk-core/testing).
- [local test] ai 7.0.143 + `MockLanguageModelV4`: `generateText` with `Output.object` returned the parsed object; non-JSON text threw `AI_NoObjectGeneratedError`; `streamText` with `simulateReadableStream` worked via `textStream`; `createUIMessageStreamResponse({ stream: toUIMessageStream({ stream: result.stream }) })` returned HTTP 200 `text/event-stream` with `data: {"type":"start"}`, `start-step`, `text-start`, `text-delta` events; `anthropic("claude-haiku-5-5")` reports provider `anthropic.messages` and spec version `v4` — package: [ai](https://www.npmjs.com/package/ai).
- Streaming helpers in v7: `fullStream` became `stream`; the `result.toUIMessageStreamResponse()`-style methods are deprecated in favour of stateless functions `createUIMessageStreamResponse({ stream })`, `pipeUIMessageStreamToResponse`, `createTextStreamResponse`; the official App Router quickstart installs `ai @ai-sdk/react zod`, uses `convertToModelMessages`, the model string `"anthropic/claude-sonnet-5.5"` (Vercel AI Gateway, the default global provider) and the client hook `useChat` from `@ai-sdk/react` — [Migration guide](https://ai-sdk.dev/docs/migration-guides/migration-guide-7-0), [Next.js quickstart](https://ai-sdk.dev/docs/getting-started/nextjs-app-router).
- [local test] provider abstraction: `createProviderRegistry({ anthropic, openai, openrouter })` resolved `anthropic:claude-haiku-5-5`, `openai:gpt-5` (reports `openai.responses`) and `openrouter:anthropic/claude-sonnet-5.5`; `customProvider({ languageModels: { fast, smart } })` mapped tier names to models. `@openrouter/ai-sdk-provider@3.1.0` logged "used in a compatibility mode. Using v2 specification compatibility mode. Some features may not be available" under ai 7 — package: [ai](https://www.npmjs.com/package/ai), [@openrouter/ai-sdk-provider](https://www.npmjs.com/package/@openrouter/ai-sdk-provider).

Snippet 17, **verified-by-execution** (unit-test an LLM call with no network):
```ts
import { generateText, Output } from "ai";
import { MockLanguageModelV4 } from "ai/test";
import { z } from "zod";

const usage = {
  inputTokens: { total: 5, noCache: 5, cacheRead: undefined, cacheWrite: undefined },
  outputTokens: { total: 4, text: 4, reasoning: undefined },
};
const model = new MockLanguageModelV4({
  doGenerate: async () => ({
    content: [{ type: "text", text: JSON.stringify({ title: "hello", score: 3 }) }],
    finishReason: { unified: "stop", raw: undefined },
    usage,
    warnings: [],
  }),
});
const schema = z.object({ title: z.string(), score: z.number() });
const res = await generateText({ model, output: Output.object({ schema }), prompt: "x" });
// res.output -> { title: "hello", score: 3 }; invalid JSON would throw AI_NoObjectGeneratedError
```

Snippet 18, **verified-from-docs** (quickstart shape) with the helper **verified-by-execution** (model call swapped to the direct provider, `maxDuration` added by me):
```ts
// app/api/chat/route.ts
import { streamText, convertToModelMessages, createUIMessageStreamResponse, toUIMessageStream, type UIMessage } from "ai";
import { anthropic } from "@ai-sdk/anthropic";

export const maxDuration = 300;

export async function POST(req: Request) {
  const { messages }: { messages: UIMessage[] } = await req.json();
  const result = streamText({
    model: anthropic("claude-haiku-5-5"),
    messages: await convertToModelMessages(messages),
  });
  return createUIMessageStreamResponse({ stream: toUIMessageStream({ stream: result.stream }) });
}
```

Snippet 19, **verified-by-execution** (provider abstraction; API keys were passed explicitly in the test):
```ts
import { createProviderRegistry, customProvider } from "ai";
import { createAnthropic } from "@ai-sdk/anthropic";
import { createOpenAI } from "@ai-sdk/openai";
import { createOpenRouter } from "@openrouter/ai-sdk-provider";

export const registry = createProviderRegistry({
  anthropic: createAnthropic(), openai: createOpenAI(), openrouter: createOpenRouter(),
});
export const tiers = customProvider({
  languageModels: {
    fast: registry.languageModel("anthropic:claude-haiku-5-5"),
    smart: registry.languageModel("anthropic:claude-opus-5-5"),
  },
});
// tiers.languageModel("fast") -> claude-haiku-5-5
```

### Inferences
- Use `Output.object` with Zod 4 schemas; on Sonnet 5.5 and Opus 5.5 the schema goes to Anthropic as native JSON schema (`additionalProperties: false`; observed for `claude-sonnet-5-5`), so keep schemas strict and small, and catch `NoObjectGeneratedError` to retry with a repair prompt or a stronger model.
- Set `maxOutputTokens` on every call: the observed default of 128,000 means a runaway generation is limited only by the model, which affects cost and function duration. A single long Opus generation can approach the Vercel limit, so stream and keep each call inside one workflow step.
- Caching arithmetic from the published multipliers: a 5-minute cache pays off from the second call (1.25x then 0.1x or 0.05x versus 1x each time); a 1-hour cache costs 2x to write and pays off from the third call within the hour; stable instructions, schemas and shared documents belong first in the prompt, volatile content last, and 512 tokens is the floor for 5.5 models.
- Model routing by price: Haiku 5.5 for extraction and classification, Sonnet 5.5 as the default workhorse, Opus 5.5 where reasoning quality dominates; wrap them in `customProvider` tiers so routing is a config change. The AI Gateway string form (`anthropic/claude-sonnet-5.5`) uses a dotted version while the direct provider uses `claude-sonnet-5-5`; do not mix the two spellings.
- Test strategy: `MockLanguageModelV4` for unit tests, a fake `fetch` passed to `createAnthropic({ fetch })` for request-shape tests (as done here), and a tiny live smoke test only in CI nightly.

### Gaps
- The official AI SDK 7 launch post was not opened (date and feature list rely on secondary sources); `@ai-sdk/workflow` and the `WorkflowAgent` were not tested; no real Anthropic call was made (no API key), so rate limits, real latency, and whether Anthropic accepts `max_tokens: 128000` on non-streaming requests are unverified; Anthropic rate-limit tiers and Vercel AI Gateway pricing were not researched; the minimum Zod version actually needed by `ai` is a range (`^3.25.76 || ^4.1.8`), and Zod 4.6.7 was used in the tests.

## 7. Next.js 16.4: latest stable, create-next-app defaults, React, and breaking changes for route handlers and proxy

### Takeaway
`next` 16.4.2 (15 Oct 2026; the 16.4 release post is dated 6 Oct 2026) with React 19.3 is the latest stable; there is no Next.js 17 post yet. A real `create-next-app@16.4.2 --yes` run produced TypeScript, ESLint 9 flat config, Tailwind v4 wired through a new `@tailwindcss/turbopack` plugin (no PostCSS config), no `src/` directory, App Router, Turbopack by default, and, new in 16.4, Cache Components and partial prefetching switched on. For route handlers the relevant breaking changes are fully async request APIs, `middleware` renamed `proxy` (Node.js runtime only), `next lint` removed, and, with Cache Components, errors on `dynamic`/`revalidate`/`fetchCache`/`dynamicParams` and on any `runtime` export.

### Cited Findings
#### Versions and release status
- npm: `next` latest **16.4.2** (2026-10-15; engines `node >=20.9.0`; dist-tags `canary` 16.5.0-canary.17, `preview` 16.3.0-preview.10; peer `react ^18.2.0 || ^19.0.0`); `react` and `react-dom` latest **19.3.1** (2026-10-14); `create-next-app` 16.4.2; `eslint-config-next` 16.4.2 (peers `eslint >=9`, `typescript >=3.3.1`) — [npm: next](https://www.npmjs.com/package/next), [npm: react](https://www.npmjs.com/package/react), [npm: eslint-config-next](https://www.npmjs.com/package/eslint-config-next).
- Release posts: Next.js 16.4 on 6 Oct 2026, 16.3 on 3 Aug 2026, 16.2 on 18 Mar 2026, 16 on 21 Oct 2025; no Next.js 17 post on the blog index — [Next.js blog](https://nextjs.org/blog).
- 16.4 says Cache Components "will become the default in Next.js 17", recommends it "as the best choice for every Next.js app", enables it for every new `create-next-app` app, ships React 19.3 (stable View Transitions, Fragment Refs, `browser()` API), smaller Turbopack disk cache and bundles, `ensureStatic`, `navigation()`/`prefetch()` APIs, `next upgrade --agent` — [Next.js 16.4](https://nextjs.org/blog/next-16-4).

#### create-next-app defaults
- Documented prompts: "Would you like to use the recommended Next.js defaults? Yes, use recommended defaults - TypeScript, ESLint, No React Compiler, Tailwind CSS, No src/ directory, App Router, Cache Components, AGENTS.md, Agent feedback"; customisation offers TypeScript, linter (ESLint, Biome or None), React Compiler, Tailwind, `src/`, App Router, Cache Components, import alias (default `@/*`); flags include `--src-dir`, `--biome`, `--no-linter`, `--webpack`, `--turbopack` ("enabled by default"), `--empty`, `--api`, `--yes` — [create-next-app](https://nextjs.org/docs/app/api-reference/cli/create-next-app) (lastUpdated 2026-09-29).
- [local test] `npx create-next-app@16.4.2 my-app --yes --skip-install --disable-git` used template `app-tw` and generated: `package.json` scripts `dev: next dev`, `build: next build`, `start: next start`, `lint: eslint` (no Turbopack flags needed); dependencies `next 16.4.2`, `react 19.3.0`, `react-dom 19.3.0`; devDependencies `@tailwindcss/turbopack ^4`, `tailwindcss ^4`, `typescript ^5` (installs as 5.9.3), `eslint ^9`, `eslint-config-next 16.4.2`, `@types/node ^20`, `@types/react ^19`, `@types/react-dom ^19`; `eslint.config.mjs` (flat config using `defineConfig`, `eslint-config-next/core-web-vitals` and `/typescript`); no `postcss.config.mjs` and `app/globals.css` starts with `@import "tailwindcss";`; app files at the project root (`app/`, no `src/`); `tsconfig` path alias `@/*` to `./*`; `AGENTS.md`; and `next.config.ts` below. Package: [create-next-app](https://www.npmjs.com/package/create-next-app).

Snippet 20, **verified-by-execution** (scaffold output; the comment on `cacheComponents` is inferred):
```ts
import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  cacheComponents: true,     // 16.4 scaffold default; answer "No" at the prompt to keep the older model
  partialPrefetching: true,
  turbopack: {
    rules: { "*.css": { loaders: ["@tailwindcss/turbopack"], as: "*.css" } },
  },
};
export default nextConfig;
```

#### Breaking changes since Next.js 15 that matter here
- Node.js 20.9+ and TypeScript 5.1+ minimum; Turbopack is the default for `next dev` and `next build` (a custom `webpack` config makes `next build` fail unless you pass `--webpack` or `--turbopack`); `experimental.turbopack` became top-level `turbopack` — [Upgrade to version 16](https://nextjs.org/docs/app/guides/upgrading/version-16) (lastUpdated 2026-10-15).
- Synchronous access to `cookies()`, `headers()`, `draftMode()`, and `params`/`searchParams` is fully removed; codemod `npx @next/codemod@canary next-async-request-api .` and `npx next typegen` for `PageProps`/`RouteContext` helpers — [Upgrade to version 16](https://nextjs.org/docs/app/guides/upgrading/version-16).
- `middleware.ts` is deprecated in favour of `proxy.ts` with a named export `proxy`; the `proxy` runtime is `nodejs` and cannot be configured, the `edge` runtime is not supported in `proxy`; `skipMiddlewareUrlNormalize` is now `skipProxyUrlNormalize` — [Upgrade to version 16](https://nextjs.org/docs/app/guides/upgrading/version-16).
- Removed or changed: `next lint` removed (use ESLint or Biome directly; `eslint-config-next@16` needs ESLint 9+, 16.4.0+ supports ESLint 10); `revalidateTag` needs a second `cacheLife` profile argument (new `updateTag` for Server Actions); parallel-route slots need `default.js`; AMP and `serverRuntimeConfig`/`publicRuntimeConfig` removed; `next/image` defaults tightened (`minimumCacheTTL` 4 hours, `qualities` `[75]`, 3 max redirects); `experimental.ppr`/`dynamicIO`/`useCache` replaced by `cacheComponents` — [Upgrade to version 16](https://nextjs.org/docs/app/guides/upgrading/version-16).
- With `cacheComponents: true`: route segment configs `dynamic`, `revalidate` and `fetchCache` now error; `dynamicParams` fails the build ("not compatible with `nextConfig.cacheComponents`"); the `runtime` export must be removed because Cache Components requires Node.js; `generateStaticParams` must return at least one param; `GET` Route Handlers prerender if they touch no uncached or runtime data, otherwise they bail out of prerendering (by throwing) and run per request, and `use cache` cannot decorate the `GET` export itself, so call a cached helper; synchronous IO such as `new Date()` or `Math.random()` in a prerendered shell is a build error — [Migrating to Cache Components](https://nextjs.org/docs/app/guides/migrating-to-cache-components), [cacheComponents](https://nextjs.org/docs/app/api-reference/config/next-config-js/cacheComponents). `maxDuration` is not among the configs listed as removed and its reference page carries no Cache Components caveat — [maxDuration](https://nextjs.org/docs/app/api-reference/file-conventions/route-segment-config/maxDuration).
- [local test] on the 16.4.2 scaffold with Cache Components on, `export const maxDuration = 300` in a route handler plus `workflow/next` compiled and built; dynamic API routes appeared as `ƒ (Dynamic)` in the route table — package: [next](https://www.npmjs.com/package/next).

Snippet 21, **verified-from-docs** (rename), exclusion matcher **inferred** from the Workflow docs note:
```ts
// proxy.ts (was middleware.ts); Node.js runtime only
export function proxy(request: Request) {
  /* auth, redirects, headers */
}
export const config = {
  matcher: ["/((?!_next/static|_next/image|\\.well-known/workflow/).*)"], // keep Workflow routes out
};
```

#### TypeScript 7 caveat
- `typescript` latest on npm is **7.0.2** (2026-07-08), the native Go compiler; the 7.0 package ships no JavaScript Compiler API (`lib/` holds only a `tsc.js` shim and a native binary), typescript-eslint caps its peer range below 6.1, and a July 2026 report says Next.js 16 then failed `next build` with "It looks like you're trying to use TypeScript but do not have the required package(s) installed" — Next.js maintainers said official support needed TS 7.1 (the release with an API), suggested aliasing `typescript` to `@typescript/typescript6`, and said a fix landed in PR #95639 behind an experimental flag (the thread was still waiting for a `next@canary` containing it; the flag name is not given) — [Next.js discussion #95633](https://github.com/vercel/next.js/discussions/95633), [DEV: TypeScript 7 has no stable compiler API](https://dev.to/gabrielanhaia/typescript-7-has-no-stable-compiler-api-yet-thats-why-typescript-eslint-wont-install-4pa), [Mergify write-up](https://mergify.com/blog/native-typescript-compiler-faster-typecheck).
- [local test] on Next.js 16.4.2 with `typescript@7.0.2` installed over the scaffold, `next build` completed and listed all routes (I did not run ESLint or inspect whether type checking ran natively); `typescript@^5` was restored afterwards (5.9.3) — package: [typescript](https://www.npmjs.com/package/typescript).

### Inferences
- Cache Components being the scaffold default does not change POST route handlers or LLM streaming handlers (always per-request); its cost is on pages: request-time data (`cookies()`, `headers()`, `searchParams`, DB reads) must sit under `<Suspense>` or be cached with `use cache`. Because Next.js 17 will make it the default, adopting it from day one avoids a later migration; an all-dynamic internal app can also answer "No" at the prompt.
- Keep `typescript` on `^5` (the scaffold default) and do not run `npm i typescript@latest`; typescript-eslint and other API-dependent tools were reported incompatible with 7.0, and my build test only proves `next build` itself tolerates 7.0.2.
- The scaffold's `@tailwindcss/turbopack` loader is Turbopack-only; if you fall back to `next build --webpack` you would need the PostCSS plugin (`@tailwindcss/postcss`, also at 4.3.3) instead.
- Vercel only offers Node 24.x and 22.x, while Next.js still allows Node 20.9; develop on Node 22.12+ or 24 to match AI SDK 7, Vitest 5 and unpdf.

### Gaps
- Next.js 17 release timing, and the exact experimental flag Next.js uses for TypeScript 7 type checking, were not found; the `@tailwindcss/turbopack` package documentation was not read; `next dev` behaviour (as opposed to `next build`/`next start`) was not exercised.

## 8. Document parsing in serverless Node: PDF (unpdf, pdf-parse, pdfjs-dist), DOCX (mammoth), HTML (Readability with linkedom or jsdom)

### Takeaway
Use `unpdf` 1.9.0 for PDF text (PDF.js 6.4.299 serverless build, zero dependencies, Node 22+), `mammoth` 1.13.0 for DOCX, and `@mozilla/readability` 0.6.0 with `linkedom` 0.18.13 for HTML; all four extracted correctly in a local Node 24 test totalling about 15 MB of node_modules. `pdf-parse` 2.4.5 is heavier (21 MB plus `pdfjs-dist` and `@napi-rs/canvas`) and has had no release since Oct 2025, raw `pdfjs-dist` is 34.9 MB and needs Node 22.13+, and `jsdom` 30 is heavier than `linkedom` and has strict Node patch requirements.

### Cited Findings
#### PDF
- `unpdf` latest **1.9.0** (2026-10-15): ships a serverless build of PDF.js (v6.4.299) with the worker inlined, works in Node.js 22+, Bun, browsers and Cloudflare Workers, needs the global `Iterator`, API `getDocumentProxy(data)` and `extractText(pdf, { mergePages: true })` returning `{ totalPages, text }`, plus `extractTextItems`, `extractLinks`, `extractImages`, `getMeta`, `renderPageAsImage`; 2.18 MB unpacked, no dependencies, optional peer `@napi-rs/canvas` for rendering; Node defaults for fonts/CMaps are resolved from a locally installed `pdfjs-dist` if present — [unpdf README](https://github.com/unjs/unpdf), [npm: unpdf](https://www.npmjs.com/package/unpdf).
- `pdf-parse` latest **2.4.5** (published 2025-10-20): v2 API `new PDFParse({ url | data }).getText()` (also `getInfo`, `getImage`, `getTable`, `getScreenshot`); the README lists Next.js + Vercel among supported targets; depends on `pdfjs-dist` and `@napi-rs/canvas`, 21.3 MB unpacked, engines `node >=20.16.0 <21 || >=22.3.0` — [pdf-parse README](https://github.com/mehmet-kozan/pdf-parse), [npm: pdf-parse](https://www.npmjs.com/package/pdf-parse).
- `pdfjs-dist` latest **6.4.299** (2026-10-03): 34.9 MB unpacked, engines `node >=22.13.0 || >=24`, optional dependency `@napi-rs/canvas` — [npm: pdfjs-dist](https://www.npmjs.com/package/pdfjs-dist).
- `officeparser` 8.1.1 (31 MB unpacked, depends on `pdfjs-dist` and `tesseract.js`) and `word-extractor` 1.0.4 (0.07 MB, legacy `.doc`) exist as broader or legacy-format options — [npm: officeparser](https://www.npmjs.com/package/officeparser), [npm: word-extractor](https://www.npmjs.com/package/word-extractor).

#### DOCX
- `mammoth` latest **1.13.0** (2026-09-26): converts `.docx` to semantic HTML (`convertToHtml`) or plain text (`extractRawText`), supports headings, lists, tables, footnotes, images (inline by default), links and comments; 1.67 MB, 8 dependencies, Node >= 12; README warning: "Mammoth performs no sanitisation of the source document, and should therefore be used extremely carefully with untrusted user input"; Markdown output is deprecated — [mammoth README](https://github.com/mwilliamson/mammoth.js), [npm: mammoth](https://www.npmjs.com/package/mammoth).

#### HTML readability
- `@mozilla/readability` latest **0.6.0** (2025-03-03, 0.15 MB): needs an external DOM in Node (README example uses jsdom with the page `url` option); `parse()` returns `title`, `content` (HTML), `textContent`, `length`, `excerpt`, `byline`, `siteName`, `lang`, `publishedTime`; options include `charThreshold` (default 500), `keepClasses`, `maxElemsToParse`; for untrusted input sanitise the output with DOMPurify and keep jsdom scripts disabled — [Readability README](https://github.com/mozilla/readability).
- `jsdom` 30.1.3 (2026-10-15): 5.54 MB, 20 dependencies, engines `node ^22.22.2 || ^24.15.0 || >=26`; `linkedom` 0.18.13 (2026-07-07): 0.91 MB, 5 dependencies, its README says it is not meant to be 100% standards compliant or a JSDOM replacement and targets lighter, faster server-side DOM work — [npm: jsdom](https://www.npmjs.com/package/jsdom), [npm: linkedom](https://www.npmjs.com/package/linkedom), [linkedom README](https://github.com/WebReflection/linkedom). Vercel only selects Node majors (22.x, 24.x) and rolls patch versions itself, so a patch-level engines range like jsdom 30 cannot be pinned there — [Supported Node.js versions](https://vercel.com/docs/functions/runtimes/node-js/node-js-versions).
- [local test] Node 24.18.1, packages installed with `--ignore-scripts`: unpdf extracted `Hello PDF World` from a hand-built one-page PDF; mammoth returned `Title Here\n\nBody paragraph text.` (raw) and `<h1>Title Here</h1><p>Body paragraph text.</p>` (HTML, one warning message) from a minimal DOCX; `new Readability(parseHTML(html).document).parse()` with linkedom returned title "My Article" and a 996-character article; the four packages with dependencies occupy 15 MB — packages: [unpdf](https://www.npmjs.com/package/unpdf), [mammoth](https://www.npmjs.com/package/mammoth), [linkedom](https://www.npmjs.com/package/linkedom), [@mozilla/readability](https://www.npmjs.com/package/@mozilla/readability).

Snippet 22, **verified-by-execution** (all three parsers):
```ts
import { extractText, getDocumentProxy } from "unpdf";
import mammoth from "mammoth";
import { parseHTML } from "linkedom";
import { Readability } from "@mozilla/readability";

export async function pdfToText(bytes: Uint8Array) {
  const pdf = await getDocumentProxy(bytes);
  return (await extractText(pdf, { mergePages: true })).text;
}
export async function docxToText(buffer: Buffer) {
  return (await mammoth.extractRawText({ buffer })).value;   // or convertToHtml({ buffer })
}
export function htmlToArticle(html: string) {
  const { document } = parseHTML(html);
  return new Readability(document).parse();                   // { title, textContent, content, ... } | null
}
```

### Inferences
- `unpdf` is the safest PDF default for Vercel: smallest footprint, no native modules unless you render pages, actively released (1.9.0 on 2026-10-15 versus pdf-parse's last release a year earlier); it handles text-layer PDFs only, so scanned PDFs need an OCR path I did not research.
- DOCX and HTML inputs are untrusted: keep mammoth output as text where possible or sanitise HTML (DOMPurify) before rendering, and treat Readability output the same way.
- Prefer `linkedom` over `jsdom` on serverless for size and engine flexibility; my test covers one synthetic article, so validate against a sample of real pages before committing.
- Fetching arbitrary URLs for Readability is an SSRF surface (private IPs, redirects); add an allow/deny policy before shipping (general security practice, not from a source above).

### Gaps
- No memory, latency or cold-start measurements on Vercel; no scanned-PDF/OCR evaluation; Readability plus linkedom was tested on a single synthetic page; `pdf-parse` v2's behaviour on Vercel was not tested.

## 9. UI and test libraries: Tailwind v4, shadcn/ui CLI, Recharts, graph visualisation (100-500 nodes), Vitest, Playwright, Zod

### Takeaway
Tailwind is on 4.3.3 and the shadcn CLI is on **4.22.0**; `shadcn init` worked on the Next.js 16.4.2 scaffold and now defaults to the Base UI flavour (`base-nova`, `@base-ui/react`) with a new `cn` helper package instead of clsx + tailwind-merge, with Radix still selectable. Recharts is on 3.10.1, Vitest on major 5 (5.0.5, Node 22.12+), Playwright 1.64.1, Zod 4.6.7. For 100-500 nodes `react-force-graph-2d` 1.29.2 (canvas) is a reasonable fit but must be loaded client-side only; `sigma` 4 (WebGL) and `@xyflow/react` 12 are the main alternatives.

### Cited Findings
#### Tailwind and shadcn/ui
- npm: `tailwindcss` latest **4.3.3** (2026-07-16; `v3-lts` tag 3.4.19), `@tailwindcss/postcss` 4.3.3, `@tailwindcss/turbopack` 4.3.3, `postcss` 8.5.30 — [npm: tailwindcss](https://www.npmjs.com/package/tailwindcss), [npm: @tailwindcss/turbopack](https://www.npmjs.com/package/@tailwindcss/turbopack).
- npm: `shadcn` latest **4.22.0** (2026-10-16, engines `node >=20.18.1`); `@base-ui/react` 1.9.0 (2026-10-09; the old name `@base-ui-components/react` is deprecated with "Package was renamed to @base-ui/react"); `radix-ui` 1.8.1; `lucide-react` 1.59.0; `tw-animate-css` 1.4.0; `cn` 0.5.0, whose description is "Fast, small, compiled class-name merging for Tailwind CSS. Drop-in replacement for clsx + tailwind-merge" with maintainer shadcn — [npm: shadcn](https://www.npmjs.com/package/shadcn), [npm: @base-ui/react](https://www.npmjs.com/package/@base-ui/react), [npm: cn](https://www.npmjs.com/package/cn).
- Docs: for Next.js run `shadcn@latest init -t next` (or `init` inside an existing app, Tailwind must already be installed), add components with `shadcn@latest add button`, optionally `--preset [CODE] --template next` from shadcn/create; components import from `@/components/ui/<name>` — [shadcn/ui: Next.js installation](https://ui.shadcn.com/docs/installation/next).
- [local test] `npx shadcn@4.22.0 init --help`: `-t/--template` (next, start, vite, react-router, laravel, astro), `-b/--base` (base, radix, aria), `-p/--preset`, `-y/--yes`, `-d/--defaults` ("--template=next --preset=base-nova"), `-c/--cwd`. `init -d -y --cwd my-app` on the 16.4.2 scaffold printed "Validating Tailwind CSS. Found v4.", wrote `components.json` (style `base-nova`, `rsc: true`, empty `tailwind.config`, css `app/globals.css`, `baseColor: neutral`, `cssVariables: true`, `iconLibrary: lucide`, aliases `@/components`, `@/lib/utils`, `@/components/ui`, `@/lib`, `@/hooks`), installed `@base-ui/react ^1.9.0`, `class-variance-authority ^0.7.1`, `cn ^0.5.0`, `lucide-react ^1.59.0`, `shadcn ^4.22.0`, `tw-animate-css ^1.4.0`, created `components/ui/button.tsx` (imports `@base-ui/react/button`) and `lib/utils.ts` (`export { cn } from "cn"`), and added `@import "tw-animate-css"`, `@import "shadcn/tailwind.css"`, `@custom-variant dark` and oklch tokens to `app/globals.css`; `next.config.ts` and the `@tailwindcss/turbopack` loader were left untouched — package: [shadcn](https://www.npmjs.com/package/shadcn).

Snippet 23, **verified-by-execution**:
```bash
npx shadcn@latest init -d -y --cwd ./my-app   # template next + preset base-nova (Base UI)
npx shadcn@latest init -t next --base radix   # flags per --help; Radix flavour (not executed)
npx shadcn@latest add button card dialog
```

#### Charts and graphs
- `recharts` latest **3.10.1** (2026-07-25; canary 3.11.0-canary.6 on 2026-10-13); peers `react`, `react-dom` and `react-is` (^16.8 to ^19); 7.45 MB unpacked, 11 dependencies — [npm: recharts](https://www.npmjs.com/package/recharts).
- `react-force-graph-2d` latest **1.29.2** (2026-09-29): canvas renderer built on `force-graph` 1.52.0 (d3-force) and `react-kapsule`, 1.68 MB; its maintainer's guidance for Next.js: the module needs `window`, so bypass SSR by wrapping the component in its own file and loading it with `dynamic(() => import(...), { ssr: false })` — [npm: react-force-graph-2d](https://www.npmjs.com/package/react-force-graph-2d), [react-force-graph issue #155](https://github.com/vasturiano/react-force-graph/issues/155).
- Alternatives on npm: `@xyflow/react` 12.12.0 (React Flow, 13.0.0-next.0 exists), `sigma` 4.0.3 with `@react-sigma/core` 6.0.0 (peer `sigma ^4`, `graphology ^0.26.0`) and `graphology` 0.26.0, `cytoscape` 3.34.4 (`react-cytoscapejs` 2.0.0 was last published 2022-09-02), `vis-network` 10.1.2, `d3-force` 3.0.0 (2021) — [npm: @xyflow/react](https://www.npmjs.com/package/@xyflow/react), [npm: sigma](https://www.npmjs.com/package/sigma), [npm: @react-sigma/core](https://www.npmjs.com/package/@react-sigma/core), [npm: cytoscape](https://www.npmjs.com/package/cytoscape).

Snippet 24, **inferred** (SSR-safe loading; Next.js has rejected `ssr: false` inside Server Components since v15, which I did not re-verify this session, so the wrapper is a Client Component):
```tsx
// components/graph/ForceGraphClient.tsx
"use client";
import dynamic from "next/dynamic";

export const ForceGraph = dynamic(() => import("./ForceGraphInner"), { ssr: false });

// components/graph/ForceGraphInner.tsx  ("use client"; wraps react-force-graph-2d)
```

#### Testing and validation libraries
- `vitest` latest **5.0.5** (2026-10-15; dist-tags `V4` 4.1.12, `V3` 3.2.7; engines `node ^22.12.0 || ^24.0.0 || >=26`); `@vitest/coverage-v8` 5.0.5 — [npm: vitest](https://www.npmjs.com/package/vitest). Vitest 5 migration notes: needs Vite >= 6.4.0 and Node >= 22.12.0, Vite is now a peer dependency (add `vite` explicitly with Yarn/pnpm strictness), inline `test.projects` inherit the root config by default, configs are no longer searched in parent directories, `clearMocks` now defaults to `true`, `vi.mock`/`vi.hoisted` inside functions or `describe` callbacks now throw, `json` and `junit` reporters write files by default — [Vitest migration guide](https://vitest.dev/guide/migration).
- `@playwright/test` latest **1.64.1** (2026-10-14; engines `node >=20`; `next` tag 1.65.0-alpha-2026-10-18) — [npm: @playwright/test](https://www.npmjs.com/package/@playwright/test).
- `zod` latest **4.6.7** (2026-10-12); `ai`, `@trigger.dev/sdk`, `drizzle-zod` and `@upstash/workflow` accept `^3.25 || ^4`; `@testing-library/react` 16.3.3 (React 18/19) and `msw` 3.0.3 (engines `node >=22.12`) are current companions — [npm: zod](https://www.npmjs.com/package/zod), [npm: @testing-library/react](https://www.npmjs.com/package/@testing-library/react), [npm: msw](https://www.npmjs.com/package/msw).

### Inferences
- For 100-500 nodes a canvas force layout (`react-force-graph-2d`) should be comfortable; I gathered no benchmark. If you need thousands of nodes, programmatic layouts or rich node UIs, move to `sigma`/`graphology` (WebGL) or `@xyflow/react` (DOM nodes, good for editable graphs but heavier per node).
- Pick the shadcn base deliberately: `-d` gives Base UI; if the team knows Radix primitives or needs a specific Radix-only component, pass the radix base explicitly.
- Vitest 5 needs Node 22.12+, matching AI SDK 7, so a single Node 24 (or 22.12+) toolchain across dev, CI and Vercel avoids version drift.

### Gaps
- No chart-performance or graph-benchmark data was collected; Recharts 3 changelog and the shadcn `chart` component's Recharts version were not checked; Playwright with Cache Components and Workflow routes was not exercised.

## 10. Recommended versions table (npm `latest` unless noted, registry read 2026-10-18)

### Takeaway
Pin exact versions of the fast-moving packages (`workflow`, `ai` and the `@ai-sdk/*` providers, `inngest`, `shadcn`, Drizzle RC) and keep a single Node 24 (or 22.12+) toolchain; avoid `typescript@latest` (7.0.2) for now.

### Cited Findings
| Package | Version | Registry date | Note | Source |
|---|---|---|---|---|
| Node.js on Vercel | 24.x (default), 22.x | n/a | 20.x deprecated 2026-10-01; local Node >= 22.12 for AI SDK 7 and Vitest 5 | [Vercel Node versions](https://vercel.com/docs/functions/runtimes/node-js/node-js-versions) |
| next | 16.4.2 | 2026-10-15 | canary 16.5.0-canary.17 | [npm](https://www.npmjs.com/package/next) |
| react, react-dom | 19.3.1 | 2026-10-14 | scaffold pins 19.3.0 | [npm](https://www.npmjs.com/package/react) |
| typescript | ^5 (resolved 5.9.3) | n/a | npm latest is 7.0.2 (2026-07-08), no JS compiler API, see gotchas | [npm](https://www.npmjs.com/package/typescript) |
| eslint, eslint-config-next | eslint ^9 (scaffold) or 10.13.0; eslint-config-next 16.4.2 | 2026-10-16 / 2026-10-15 | 16.4.0+ supports ESLint 10 | [npm](https://www.npmjs.com/package/eslint) |
| @types/node | ^24 (24.19.2) | 2026-10-09 | my pick to match Node 24 (inferred); scaffold uses ^20; latest is 26.6.5 | [npm](https://www.npmjs.com/package/@types/node) |
| tailwindcss, @tailwindcss/turbopack, @tailwindcss/postcss | 4.3.3 | 2026-07-16 | scaffold uses the turbopack plugin; postcss plugin for webpack | [npm](https://www.npmjs.com/package/tailwindcss) |
| shadcn (CLI) | 4.22.0 | 2026-10-16 | default preset base-nova (Base UI) | [npm](https://www.npmjs.com/package/shadcn) |
| @base-ui/react / radix-ui | 1.9.0 / 1.8.1 | 2026-10-09 / 2026-10-12 | choose one base | [npm](https://www.npmjs.com/package/@base-ui/react) |
| lucide-react, tw-animate-css, cn | 1.59.0, 1.4.0, 0.5.0 | 2026-10-17, 2025-09-24, cn package modified 2026-10-16 | installed by shadcn init | [npm](https://www.npmjs.com/package/lucide-react) |
| recharts | 3.10.1 | 2026-07-25 | canary 3.11 | [npm](https://www.npmjs.com/package/recharts) |
| react-force-graph-2d | 1.29.2 | 2026-09-29 | client-only | [npm](https://www.npmjs.com/package/react-force-graph-2d) |
| @xyflow/react / sigma / @react-sigma/core / graphology | 12.12.0 / 4.0.3 / 6.0.0 / 0.26.0 | 2026-09-24 / 2026-10-15 / 2026-10-14 / 2025-01-26 | alternatives | [npm](https://www.npmjs.com/package/sigma) |
| zod | 4.6.7 | 2026-10-12 | ai peers `^3.25.76 \|\| ^4.1.8` | [npm](https://www.npmjs.com/package/zod) |
| ai | 7.0.143 | 2026-10-16 | Node >= 22, ESM-only | [npm](https://www.npmjs.com/package/ai) |
| @ai-sdk/anthropic / @ai-sdk/openai / @ai-sdk/react / @ai-sdk/gateway | 4.0.82 / 4.0.96 / 4.0.147 / 4.0.116 | 2026-10-16 | v7 line | [npm](https://www.npmjs.com/package/@ai-sdk/anthropic) |
| @openrouter/ai-sdk-provider | 3.1.0 | 2026-09-19 | peer `ai ^7`; compat-mode warning seen | [npm](https://www.npmjs.com/package/@openrouter/ai-sdk-provider) |
| workflow / @workflow/next / @workflow/vitest | 5.2.2 / 5.0.5 / 5.0.5 | 2026-10-13 | GA since 2026-04-16 | [npm](https://www.npmjs.com/package/workflow) |
| inngest / inngest-cli | 4.24.0 / 1.46.0 | 2026-10-14 / 2026-10-06 | SDK v4 | [npm](https://www.npmjs.com/package/inngest) |
| @trigger.dev/sdk | 4.7.4 | 2026-10-14 | v4 | [npm](https://www.npmjs.com/package/@trigger.dev/sdk) |
| drizzle-orm / drizzle-kit | stable 0.45.4 / 0.31.11; rc 1.0.0-rc.4 / 1.0.0-rc.4 | 2026-10-08 / 2026-09-21 | docs teach `@rc`; pick one line | [npm](https://www.npmjs.com/package/drizzle-orm) |
| @electric-sql/pglite | 0.5.10 | 2026-10-14 | in-memory Postgres for tests | [npm](https://www.npmjs.com/package/@electric-sql/pglite) |
| postgres / pg / @neondatabase/serverless / @supabase/supabase-js | 3.4.9 / 8.23.1 / 1.2.0 / 2.118.0 | 2026-04-05 / 2026-09-30 / 2026-10-01 / 2026-10-15 | supabase-js needs Node >= 22 | [npm](https://www.npmjs.com/package/postgres) |
| unpdf / mammoth / @mozilla/readability / linkedom | 1.9.0 / 1.13.0 / 0.6.0 / 0.18.13 | 2026-10-15 / 2026-09-26 / 2025-03-03 / 2026-07-07 | tested together | [npm](https://www.npmjs.com/package/unpdf) |
| jsdom (alternative DOM) | 30.1.3 | 2026-10-15 | engines `^22.22.2 \|\| ^24.15.0 \|\| >=26` | [npm](https://www.npmjs.com/package/jsdom) |
| vitest / @vitest/coverage-v8 | 5.0.5 | 2026-10-15 | Node >= 22.12, Vite >= 6.4 | [npm](https://www.npmjs.com/package/vitest) |
| @playwright/test | 1.64.1 | 2026-10-14 | | [npm](https://www.npmjs.com/package/@playwright/test) |
| @vercel/functions / @vercel/blob / vercel (CLI) | 3.10.1 / 2.8.2 / 64.5.0 | 2026-10-13 / 2026-10-14 / 2026-10-16 | `getDeadline`, `waitUntil`; Blob client uploads | [npm](https://www.npmjs.com/package/@vercel/functions) |

### Inferences
- I recommend pinning exact versions for `workflow`, `ai`, `@ai-sdk/*`, `inngest`, `shadcn` and (if used) the Drizzle RC, because each published patch or minor releases within the last week; `^` ranges are fine for stable utilities such as `zod`, `unpdf`, `mammoth`.

### Gaps
- Dates for `@types/node@24.19.2` and `eslint@9` come from the registry's recent-versions list; `drizzle-zod`, `@vercel/queue` and `@ai-sdk/workflow` (2.0.75) were not adopted or tested.

## 11. Gotchas (each with its source)

### Takeaway
The expensive surprises are: Hobby is non-commercial, a 4.5 MB body cap, `after()` is not durable, Workflows has no concurrency control and a version skew with `@workflow/ai`, AI SDK 7 renames and Node 22 floor, a 128K default `max_tokens`, Cache Components on by default, the new Tailwind Turbopack plugin, Drizzle's RC split, and TypeScript 7 as npm `latest`.

### Cited Findings
#### Platform and cost
- Hobby is limited to "non-commercial, personal use only", and its cron runs once a day at hour precision — [Hobby plan](https://vercel.com/docs/plans/hobby), [Cron pricing](https://vercel.com/docs/cron-jobs/usage-and-pricing).
- Bodies over 4.5 MB fail with 413, so route document uploads around functions — [limits](https://vercel.com/docs/functions/limitations), [KB](https://vercel.com/kb/guide/how-to-bypass-vercel-body-size-limit-serverless-functions).
- `after()` and `waitUntil` share the route `maxDuration` and are cancelled at timeout, so they are not a job queue — [after()](https://nextjs.org/docs/app/api-reference/functions/after), [@vercel/functions](https://vercel.com/docs/functions/functions-api-reference/vercel-functions-package).
- Fluid compute lets concurrent invocations share one process and "global state", so avoid per-request mutable module state — [Fluid compute](https://vercel.com/docs/fluid-compute).
- Provisioned memory is billed while a function waits on an LLM even though Active CPU is not — [Fluid pricing](https://vercel.com/docs/functions/usage-and-pricing).
- Cron: no retries, best-effort and possibly duplicate delivery, GET to the production URL only, no local cron, redirects not followed; write idempotent handlers and protect with `CRON_SECRET` — [Managing Cron Jobs](https://vercel.com/docs/cron-jobs/manage-cron-jobs).
- The 1,800 s duration is beta, per-function only, unavailable with Secure Compute and Static IPs; long HTTP/1.1 idle connections can be dropped, so send heartbeats — [duration docs](https://vercel.com/docs/functions/configuring-functions/duration).
- Vercel offers only Node 24.x and 22.x and rolls patch versions itself; Node 20 deprecation date 2026-10-01 — [Node versions](https://vercel.com/docs/functions/runtimes/node-js/node-js-versions).

#### Orchestration
- Workflows limits to design around: 25,000 events and 10,000 steps per run, 240 s replay cap, 50 MB payloads, 1-day retention on Hobby, run data visible to team owners — [Workflow pricing and limits](https://vercel.com/docs/workflows/pricing), [Vercel Workflows docs](https://vercel.com/docs/workflows).
- Workflow code must be deterministic: strict sandbox (no `WeakRef`, `FinalizationRegistry`; `Date()` returns a string), I/O only in steps — [What is new in v5](https://workflow-sdk.dev/docs/whats-new).
- With `proxy.ts` present, exclude `.well-known/workflow/` from its matcher — [Workflow getting started](https://workflow-sdk.dev/docs/getting-started/next).
- `@workflow/ai@5.0.3` peers on `ai@^6` while `ai@latest` is 7.0.143 — [npm: @workflow/ai](https://www.npmjs.com/package/@workflow/ai).
- Workflows has no concurrency/throttle feature; Inngest does but its free plan allows only 5 concurrent steps — [docs dump](https://workflow-sdk.dev/llms.txt), [Inngest pricing](https://www.inngest.com/pricing).
- Inngest v4: `INNGEST_DEV=1` for local, `triggers` inside options, checkpointing on by default so set `checkpointing.maxRuntime` below the route `maxDuration`; any single step must fit the host timeout; 1,000 steps, 4 MiB per step and 32 MiB per run — [quick start](https://www.inngest.com/docs/getting-started/nextjs-quick-start), [deploy](https://www.inngest.com/docs/deploy/vercel), [limits](https://www.inngest.com/docs/usage-limits/inngest).
- Sources disagree on Inngest's Marketplace free tier (50K versus 100K executions); Inngest's pricing page says 50k — [Inngest pricing](https://www.inngest.com/pricing), [Vercel changelog](https://vercel.com/changelog/inngest-joins-the-vercel-marketplace).

#### Database
- Supabase transaction pooler (6543): `prepare: false`, no session features; direct connections are IPv6-only without the add-on; Free projects pause after 1 week of inactivity — [Supabase connecting](https://supabase.com/docs/guides/database/connecting-to-postgres), [Supabase pricing](https://supabase.com/pricing).
- Neon driver 1.x: `neon()` works only as a tagged template; use WebSocket `Pool` for interactive transactions — [Neon serverless driver](https://neon.com/docs/serverless/serverless-driver).
- Drizzle: npm `latest` is 0.45.4 but docs install `@rc`; the RC changes the migrations folder layout (`drizzle-kit up` converts it) and removes the `drizzle-kit/api` export (use `drizzle-kit/api-postgres`) — [Drizzle upgrade](https://orm.drizzle.team/docs/upgrade-v1), [npm: drizzle-orm](https://www.npmjs.com/package/drizzle-orm).
- Run migrations on the direct/unpooled URL (`POSTGRES_URL_NON_POOLING`, `DATABASE_URL_UNPOOLED`), not the pooler — [Supabase Marketplace](https://supabase.com/docs/guides/integrations/vercel-marketplace), [Neon integration](https://neon.com/docs/guides/vercel-native-integration).

#### AI SDK and Anthropic
- AI SDK 7 needs Node 22+, is ESM-only, renames `system` to `instructions`, `stepCountIs` to `isStepCount`, `onFinish` to `onEnd`, rejects system messages inside `messages` by default, and `generateObject` is deprecated — [migration guide](https://ai-sdk.dev/docs/migration-guides/migration-guide-7-0), [npm: ai](https://www.npmjs.com/package/ai).
- The provider sends `max_tokens: 128000` when you set none [local test] — set `maxOutputTokens`; package [@ai-sdk/anthropic](https://www.npmjs.com/package/@ai-sdk/anthropic).
- Model ID spelling differs: `claude-sonnet-5-5` for the direct provider versus `anthropic/claude-sonnet-5.5` for the Gateway — [Anthropic provider](https://ai-sdk.dev/providers/ai-sdk-providers/anthropic), [quickstart](https://ai-sdk.dev/docs/getting-started/nextjs-app-router).
- Cache minimum is 512 tokens on the 5.5 models; the AI SDK page still lists older, larger minimums — [Anthropic prompt caching](https://platform.claude.com/docs/en/build-with-claude/prompt-caching), [AI SDK Anthropic page](https://ai-sdk.dev/providers/ai-sdk-providers/anthropic).
- `@openrouter/ai-sdk-provider@3.1.0` logs a v2 compatibility-mode warning under ai 7 [local test] — package [@openrouter/ai-sdk-provider](https://www.npmjs.com/package/@openrouter/ai-sdk-provider).
- Sources disagree on whether Sonnet 5.5 can run with thinking disabled — [AI SDK Anthropic page](https://ai-sdk.dev/providers/ai-sdk-providers/anthropic), [Anthropic models overview](https://platform.claude.com/docs/en/about-claude/models/overview).

#### Next.js, tooling and parsing
- New apps get Cache Components and partial prefetching; `dynamic`/`revalidate`/`fetchCache`/`dynamicParams` configs error, a `runtime` export is not allowed, `generateStaticParams` cannot return `[]` — [Migrating to Cache Components](https://nextjs.org/docs/app/guides/migrating-to-cache-components).
- Next.js 16 removed sync `params`/`cookies()`/`headers()`, renamed `middleware` to `proxy` (Node.js only), removed `next lint`, and fails `next build` when a custom `webpack` config exists unless you pass a flag — [Upgrade to version 16](https://nextjs.org/docs/app/guides/upgrading/version-16).
- The scaffold uses `@tailwindcss/turbopack` with no PostCSS config; a webpack build needs `@tailwindcss/postcss` instead — [local test: create-next-app](https://www.npmjs.com/package/create-next-app).
- `typescript@latest` is 7.0.2 with no JS compiler API; typescript-eslint is reported incompatible; keep `^5` — [Next.js discussion #95633](https://github.com/vercel/next.js/discussions/95633), [DEV article](https://dev.to/gabrielanhaia/typescript-7-has-no-stable-compiler-api-yet-thats-why-typescript-eslint-wont-install-4pa).
- `shadcn init -d` gives Base UI plus a new `cn` package, not Radix plus clsx/tailwind-merge — [local test: shadcn](https://www.npmjs.com/package/shadcn), [npm: cn](https://www.npmjs.com/package/cn).
- Vitest 5: Node >= 22.12, Vite peer, `clearMocks` defaults to true, `vi.mock` inside functions throws — [Vitest migration](https://vitest.dev/guide/migration).
- `react-force-graph-2d` crashes on the server with "window is not defined"; load it client-only — [issue #155](https://github.com/vasturiano/react-force-graph/issues/155).
- Parsing: `pdf-parse` has not been released since Oct 2025 and is 21 MB; `pdfjs-dist` 6 needs Node >= 22.13; `unpdf` needs Node 22+ and the global `Iterator`; `jsdom` 30 needs Node `^22.22.2 || ^24.15.0`; `mammoth` does no sanitisation — [unpdf README](https://github.com/unjs/unpdf), [npm: pdfjs-dist](https://www.npmjs.com/package/pdfjs-dist), [npm: jsdom](https://www.npmjs.com/package/jsdom), [mammoth README](https://github.com/mwilliamson/mammoth.js).

### Inferences
- Most of these gotchas collapse into three rules: treat Vercel Functions as short request handlers and push anything long into Workflows/Inngest; keep one Node 22.12+/24 toolchain and pin fast-moving packages; assume every LLM and DB call can be retried and make it idempotent.

### Gaps
- Items not verified this session: the `ssr: false` restriction inside Server Components (stated from prior knowledge in snippet 24), real Vercel deployment behaviour of any snippet, and whether the TypeScript 7 build in my local test performed native type checking.

