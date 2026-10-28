# Parallel World Simulator — Testing

Status: **v1.0** (2026-10-18) · Implements DESIGN §10 and the test-related requirements (NFR-05, NFR-10, NFR-18, NFR-20, FR-MOCK-01…05). DESIGN wins on any conflict.
Read with: `CONVENTIONS.md` (Definition of Done), `ARCHITECTURE.md` (drivers, jobs), `ENGINE.md` (algorithm invariants), `FOLDER_STRUCTURE.md` §7 (test layout).
**(doc decision)** marks a choice DESIGN does not make; all are listed in §15. **scaffold** = already present in the repository.

---

## 1. Principles
- **Test-driven, always**: write the failing test, run it and watch it fail, write the minimal code, run it green, refactor. Bug fixes start with a test that reproduces the bug.
- **Behaviour, not implementation**: assert on outputs, stored rows and HTTP responses, not on private calls. Names state the behaviour: `returns no band when fewer than two replicas finished`.
- **Arrange–Act–Assert** layout in every test (the scaffold's `tests/integration/db.test.ts` is the model).
- **No network**: the mock provider replaces the LLM, the inline driver replaces Inngest, PGlite replaces Supabase. Only the live smoke test (§14) talks to real services.
- **Real Postgres semantics**: PGlite runs the committed migrations, the same SQL production runs.
- **Determinism** (§6): the same seed gives the same result; a flaky unit or integration test is a bug.
- Fix the implementation, not the test, unless the test is wrong (and then say why in the commit).

## 2. Pyramid and tools
| Layer | Tool (version) | What it covers | Location | Command | Budget |
|---|---|---|---|---|---|
| Unit | Vitest 5.0.5, `environment: node` | pure functions: samplers, feed ranking, hot score, stance update, metrics, aggregation, PSM and Gabor-Granger maths, schemas and converters, prompt builders (snapshots), SSRF guard (fake DNS), chunker, env parsing, error mapping, cost maths | colocated `lib/**/*.test.ts` | `pnpm test` | whole suite < 30 s |
| Component (optional) | Vitest + `@testing-library/react` + `happy-dom` (add, pinned, with the first such test) **(doc decision)** | logic-heavy client hooks and components | `features/**/*.test.tsx`, `components/**/*.test.tsx` | `pnpm test` | — |
| Integration | Vitest + PGlite 0.5 in memory + mock provider + inline driver | migrations, repositories, route handlers, drivers, the full pipeline | `tests/integration/**/*.test.ts` | `pnpm test:integration` | pipeline < 60 s in CI (NFR-05) |
| Job functions | `@inngest/test` 1.0 (`InngestTestEngine`) | step sequence, options, retry behaviour of the Inngest adapters | `tests/integration/jobs/` | `pnpm test:integration` | — |
| End-to-end | Playwright 1.64.1 | journeys, examples, visual snapshots, accessibility, access gate | `tests/e2e/*.spec.ts` | `pnpm test:e2e` | < 5 min in CI |
| Live smoke | `scripts/smoke-live.ts` | real provider: structured output, caching, cost, streaming | — | `pnpm smoke:live` | ≈ $0.05, on demand |

Mocks for the AI SDK: the app's mock provider (`AI_PROVIDER=mock`, or no provider key set) serves every role from seeded generators in < 5 ms at $0 and never constructs a real client (FR-MOCK-01). Unit tests of `lib/ai/structured.ts` itself use `MockLanguageModelV4` from `ai/test` (verified 2026-10-18 in `ai` 7.0.143) to script responses: valid JSON, invalid JSON (`AI_NoObjectGeneratedError`), 429s, slow streams.

Vitest 5 behaviours to remember: `clearMocks` defaults to `true`; `vi.mock` and `vi.hoisted` must sit at module top level (inside functions or `describe` they throw); inline `test.projects` inherit the root config; configs are not searched in parent directories; the `json` and `junit` reporters write files by default. Node ≥ 22.12 is required.

## 3. Commands
The scaffold defines `dev`, `build`, `start`, `lint`, `db:generate`, `db:studio`. The rest are added by Phase 0/5 tasks with these definitions **(doc decision)**:

```json
{
  "typecheck": "tsc --noEmit",
  "test": "vitest run --project unit",
  "test:watch": "vitest --project unit",
  "test:integration": "vitest run --project integration",
  "test:coverage": "vitest run --coverage",
  "test:e2e": "playwright test --project=chromium",
  "test:e2e:all": "playwright test",
  "test:e2e:update": "playwright test --project=chromium --update-snapshots",
  "check": "pnpm lint && pnpm typecheck && pnpm test && pnpm test:integration && pnpm build",
  "check:tokens": "node scripts/check-tokens.mjs",
  "smoke:live": "tsx scripts/smoke-live.ts",
  "db:migrate": "tsx scripts/db-migrate.ts",
  "db:reset": "tsx scripts/db-reset.ts",
  "seed:examples": "tsx scripts/seed-examples.ts",
  "inngest:dev": "npx inngest-cli@latest dev -u http://localhost:3000/api/inngest"
}
```
`pnpm lint` runs ESLint directly (`next lint` was removed in Next 16). `pnpm test:e2e` builds nothing itself: locally it starts `next dev`, in CI it reuses the build artefact (§10).

## 4. Configuration
### 4.1 Vitest (`vitest.config.mts`)
The repository runs the unit and integration globs in one project (the scripts select tests by path); since the Phase 1 exit (T1.7) it resolves `server-only` to the stub, excludes `lib/**/types.ts` from coverage and enforces the thresholds below. Target configuration:
```ts
const root = fileURLToPath(new URL("./", import.meta.url));
export default defineConfig({
  resolve: { alias: { "@": root, "server-only": `${root}tests/stubs/server-only.ts` } },
  test: {
    environment: "node",
    exclude: [...configDefaults.exclude, "tests/e2e/**", ".next/**", ".data/**"],
    projects: [
      { test: { name: "unit", include: ["lib/**/*.test.ts", "components/**/*.test.{ts,tsx}", "features/**/*.test.{ts,tsx}"], testTimeout: 10_000 } },
      { test: { name: "integration", include: ["tests/integration/**/*.test.ts"], setupFiles: ["tests/integration/setup.ts"], testTimeout: 60_000, hookTimeout: 60_000 } },
    ],
    coverage: {
      provider: "v8", include: ["lib/**/*.ts"], exclude: ["lib/**/*.test.ts", "lib/db/migrations/**", "lib/**/types.ts"],
      reporter: ["text", "html", "lcov"], thresholds: { lines: 80, functions: 80, branches: 80, statements: 80 },
    },
  },
});
```

### 4.2 Integration setup (`tests/integration/setup.ts`)
Sets `PGLITE_DIR=memory://`, `JOB_DRIVER=inline`, `NODE_ENV=test`, deletes every provider key (so the mock provider is inferred) and `ACCESS_CODE`, then calls `clearEnvCache()`. Two isolation styles:
- Engine, repository and pipeline tests build their own context on `createTestDb()` (scaffold: a fresh, isolated in-memory database with the committed migrations) and close it in `afterAll`.
- Route-handler tests call `setupApiDatabase()` (`tests/integration/helpers/api-db.ts`) and use the process-wide handle from `getDb()`; it closes the database after each test, so the next test gets a fresh in-memory database **(doc decision)**. Read-only suites that share one expensive pipeline fixture (`readyWorld()`, `finishedRunGroup()`) call `setupApiDatabase("all")` and build the fixture once in `beforeAll` (PD-21); suites that create queued groups with `holdJobs()` must not share a database with a test that expects the inline driver to run, because the dispatcher hands slots to the oldest queued replicas. Vitest isolates test files, so files never share a database.

### 4.3 Playwright (`playwright.config.ts`)
```ts
export default defineConfig({
  testDir: "tests/e2e", testMatch: "**/*.spec.ts",
  fullyParallel: false, workers: process.env.CI ? 1 : undefined, retries: process.env.CI ? 2 : 0,
  reporter: [["list"], ["html", { open: "never" }]],
  use: { baseURL: "http://localhost:3100", trace: "on-first-retry", screenshot: "only-on-failure", contextOptions: { reducedMotion: "reduce" } },
  expect: { toHaveScreenshot: { maxDiffPixelRatio: 0.01, animations: "disabled" } },
  projects: [
    { name: "chromium", use: { ...devices["Desktop Chrome"] } },
    { name: "firefox", use: { ...devices["Desktop Firefox"] } },   // nightly
    { name: "webkit", use: { ...devices["Desktop Safari"] } },     // nightly
  ],
  webServer: {
    command: process.env.CI ? "pnpm start --port 3100" : "pnpm dev --port 3100",
    url: "http://localhost:3100/api/health", reuseExistingServer: !process.env.CI, timeout: 120_000,
    env: { PGLITE_DIR: "memory://", JOB_DRIVER: "inline", AI_PROVIDER: "mock" },
  },
});
```
Port 3100 keeps e2e away from a running dev server on 3000; one worker in CI because the inline driver runs one job at a time **(doc decision)**.

## 5. Fixtures
- **Example library** (`lib/templates/examples/`) is the canonical fixture set: the integration pipeline uses example 1's facts (ENGINE §21.2), and e2e runs all three examples to a finished report (FR-EX-04).
- **Seed files** in `tests/fixtures/seeds/`: `sample.pdf` (text layer), `scanned.pdf` (no text layer → rejected with the OCR hint), `sample.docx`, `sample.md`, `sample.txt`, `article.html`, `injection.txt` (contains "ignore previous instructions …"), `not-a-pdf.pdf` (renamed binary → "Unsupported file type").
- **Factories** in `tests/integration/helpers/factories.ts`: `makeScenario(overrides)`, `makeWorld(…)`, `makeRunGroup(…)` return new objects (overrides are spread, never mutated) and insert through repositories.
- **No recorded LLM fixtures**: the mock provider is the fixture (DESIGN decision 12).
- **Network doubles**: `lib/ingest/url-fetch.ts` takes its resolver and address policy as injectable dependencies (defaults: real DNS and the `BlockList`) **(doc decision)**. Unit tests use fake resolvers; an integration test serves pages from a local HTTP server and allows only that server's address, so redirects to blocked ranges are tested without the internet.

## 6. Determinism rules
- **Randomness** only from `lib/engine/random.ts`: xoshiro128** streams seeded by cyrb128 from keys `pws:<seed>:<label>…` derived from (seed, purpose, round, agent), never from one sequential stream shared across steps (ENGINE §1); `Math.random`, `Date.now` and `new Date()` are banned in `lib/engine/**` and `lib/ai/mock/**` (lint).
- **Time** only from `ctx.clock`; tests inject a fixed clock.
- **Mock provider** output is a pure function of `(mockContext, stream key)`: `structuredCall` passes `mockContext` and `mockSeedKey`, and the generator draws from `pws:<seed>:mock:<purpose>:<round>:<index>` (ENGINE §0.2, §19). UUIDs never enter keys, so two runs with the same seeds are byte-identical.
- **Ordering**: every query that feeds a computation has a total order (an id or ordinal tie-breaker); results are keyed by agent and sorted before writing, never taken in LLM completion order.
- **Comparisons exclude ids and timestamps** (FR-MOCK-03): compare `runs.digest`, `reports.evidence_hash` and canonical exports that use post refs instead of ids (ENGINE §21.2); `tests/integration/helpers/canonical.ts` produces the canonical exports.
- **Scheduling**: the inline driver runs one job at a time, parallel steps sequentially and each step once (no retries, API.md §6.5); LLM back-off delays in `lib/ai` are 0 ms under `NODE_ENV=test`.
- **Seeds and env**: constants (`BASE_SEED = 1000`); tests never read a developer's `.env.local` (the setup clears provider keys).

## 7. The integration pipeline scenario
The canonical scenario and its invariants are **ENGINE §21.2**; `tests/integration/pipeline.test.ts` implements them through the production code path (feature commands → inline driver → job definitions → engine) in mock mode. Setup: scenario `launch_pricing` with one pasted-text seed (example 1 facts) → extract → world N = 12 (seed 7, library segments, plus 4 named actors) → run group "$249" (`uniform-12h`, 3 rounds, **2 replicas**, `maxActivePerRound` 12) → report (`launch_pricing_memo`) → panel (all agents; PSM, Gabor-Granger at $199/$249/$299/$333, one scale question).

| Area | Invariants (ENGINE §21.2 numbers in brackets) |
|---|---|
| Statuses | scenario `ready`, world `ready` (12 population agents + 4 actors), group and both replicas `completed`, report `ready`, panel `completed` [1]; no `error`-level job events |
| Rounds and states | `run_rounds` rows 0–3 all `settled` with metrics; 3 × 16 `exposures` and 4 × 16 `agent_states` rows per replica; every state in range; awareness non-decreasing; `aware` ⇔ awareness ≥ 0.5 [2] |
| Posts and events | Feed ≤ 280 and Forum ≤ 800 characters; no reply or like targets the author's own post; every reply's root resolves; each event applied exactly once per replica [3] |
| Ledger | every `llm_calls` row has provider `mock` and cost 0; Σ cost per replica equals `runs.cost_usd` [4], and `progress.costSoFarUsd` matches |
| Step names | the inline driver log equals `init, round-01-events, round-01-batch-01, round-01-settle, …, round-03-narratives, finalize` [5]; every step has `step.started` and `step.completed` events |
| Determinism | two runs on fresh databases give identical `runs.digest`, `reports.evidence_hash` and canonical report exports [6] |
| Resume | failing replica 1 after `round-02-settle` (the inline fault hook) and resuming gives the same digest [7] |
| Report | the verdict is one of the four values and ≤ `conditional_go`; ≥ 10 validated quotes or the top-up block; the synthetic-evidence label verbatim in Methodology and export; the audit lists kept and dropped citations [8] |
| Panel | PMC ≤ OPP ≤ PME and PMC ≤ IPP ≤ PME; the Gabor-Granger demand curve is non-increasing; per-segment n sums to 12 [9] |
| Isolation | interviews never change `agent_states` or `posts` [10] |
| Time | < 60 s in CI (NFR-05) [11] |

Additional assertions in the same file **(doc decision)**: segment shares sum to 1 ± 1e-9 and a skeptical segment exists; sampled numeric attributes are unchanged by persona writing; no self-follows or duplicate follows; for a sample of inactive agents the stored opinion equals the Friedkin–Johnsen formula recomputed from stored inputs (1e-9) and active agents equal the clamped 0.6/0.4 blend; the two replicas' digests differ from each other; every `llm_calls` row has role, purpose and `step_id`.

Companion tests:
- `tests/integration/runs/resume.test.ts`: cancel during round 2 → every unfinished replica shows `cancelled` at once (optimistic cancel) and no further step starts; Resume → completes; settled rounds are untouched and the partial round is recomputed from its start (DM §8.3); the digest equals an uninterrupted run (FR-RUN-15).
- `tests/integration/runs/retry.test.ts`: under `InngestTestEngine` a step that throws once is retried and the run completes, with a `step.retry` warning naming the step and attempt (FR-RUN-13); under the inline driver (single attempt) `failOnce("round-02-batch-01")` fails the replica, **Resume** finishes it, and the digest equals the baseline.
- `tests/integration/runs/cost-cap.test.ts`: with a test price table for the mock model, a replica stops before the batch that would exceed `maxCostUsd` (`cost_cap`) and a group stops at `maxGroupCostUsd` (`group_cost_cap`); the round still settles and the replica ends `completed_partial` (FR-COST-04, ENGINE §16.4).
- `tests/integration/runs/multi-batch.test.ts`: `maxActivePerRound` 40 on N = 60 forces several `round-NN-batch-BB` steps per round; every LLM-active agent lands in exactly one batch, and the digest is unchanged when mock calls complete in random order (test-only delays) **(doc decision)**.
- `tests/integration/jobs/step-names.test.ts`: the same job yields the same step-name sequence under the inline driver and under `InngestTestEngine` (FR-MOCK-05).
- `tests/integration/jobs/dispatch.test.ts`: with `MAX_CONCURRENT_RUNS = 1`, `dispatchQueuedRuns` dispatches one replica, the second stays `queued` until the first finishes, and concurrent dispatch calls never over-allocate (FR-REP-03, API.md §6.4).

## 8. Testing a prompt builder (snapshot)
Prompt builders are pure: `(input) => { instructions, messages }`. A prompt test:
1. **Arrange** a fixed input from factories (fixed seed, fixed clock), including text from `injection.txt` where the prompt carries seed text.
2. **Act**: build the prompt.
3. **Assert** a readable file snapshot, `expect(rendered).toMatchFileSnapshot("./__snapshots__/agent-turn.prompt.txt")`, plus structural checks: untrusted text appears only inside the delimited data block and exactly once; closing-tag lookalikes are neutralised; the stable persona prefix comes first and is identical across rounds (cache eligibility) and, for agent personas, is ≥ 512 tokens by the chars ÷ 4 estimate; the call options carry an explicit `maxOutputTokens` (a separate unit test iterates every purpose in `lib/config/models.ts`, FR-COST-08).

Snapshot updates (`pnpm test -u`) are reviewed line by line in the PR. A prompt change is a behaviour change: update `ENGINE.md` first and run the live smoke test (§14).

## 9. Testing a route handler (direct invocation)
Import the exported method from the route file and call it with a standard `Request`; no server is started.
```ts
import { POST } from "@/app/api/run-groups/route";

const response = await POST(new Request("http://localhost/api/run-groups", {
  method: "POST",
  headers: { "content-type": "application/json", origin: "http://localhost" },
  body: JSON.stringify(input),
}));
expect(response.status).toBe(201);
expect(await response.json()).toMatchObject({ ok: true });
// Dynamic segments: GET(request, { params: Promise.resolve({ id }) }); Next 16 params are promises.
```
Cover per route: the happy path; validation failure (400 `VALIDATION` with `details.issues`); hard limits (9 replicas → 422 `LIMIT_EXCEEDED`, FR-COST-05); not found; state conflicts (409 `CONFLICT`); an idempotent replay with the same `requestId` (200, `replayed: true`); gate on (401 without a cookie, success with a cookie minted by `lib/utils/access-token.ts`); the envelope shape on every response; `cache-control: no-store` and `x-request-id`; status endpoints answering `If-None-Match` with 304 (API.md §1.4). Uploads build `FormData` with `new File([bytes], name, { type })`. The streamed interview route is read to the end of `response.body`, then the stored transcript is asserted. Health returns 503 when the database check fails (inject a failing facade with a top-level `vi.mock`).

## 10. End-to-end flows
The web server runs with in-memory PGlite, the inline driver and the mock provider: `next dev` locally (DESIGN §10), `next start` on the CI build artefact (faster, no on-demand compilation) **(doc decision)**.
- **`journey.spec.ts`**: dashboard → **New scenario** (Launch & pricing template, question) → paste a text seed → create → extraction reaches Ready → World tab → **Build world** (N = 12) → segments and agents visible → **New run** with defaults → live page reaches Completed with metric panels and the Feed → auto-generated report shows verdict, predictions, at least one chart with its table twin and quote cards linking to posts → **Export Markdown** triggers a download → Interview: pick an agent, ask a question, the streamed answer appears and survives a reload → Panel with the PSM questions → results with the price-sensitivity chart.
- **`examples.spec.ts`**: **Load examples** twice still shows three examples (FR-EX-05); **Try an example** runs each to a finished report (FR-EX-03, FR-EX-04).
- **`visual.spec.ts`**: `/`, `/scenarios/new`, the scenario hub tabs, a finished `/runs/[groupId]`, `/reports/[id]`, `/runs/[groupId]/interview` and `/settings` at **390, 768 and 1280 px**, each in **light and dark** (`colorScheme` emulation, plus one explicit ThemeToggle switch). Wait for `document.fonts.ready`; mask volatile regions (relative times, request ids). Baselines are generated only in the Linux Playwright container; the nightly run adds 1024 and 1536 px (UI §9.4).
- **`a11y.spec.ts`**: `@axe-core/playwright` (add, pinned) on every route in both themes; zero serious or critical violations (NFR-18).
- **`access-gate.spec.ts`**: a second web server on another port with `ACCESS_CODE` set: redirect to `/access`, a generic error for a wrong code, return to the requested page on the right code, 401 from `/api/scenarios` without the cookie, **Sign out** clears it.

Waits are deterministic: `await expect(page.getByRole("status")).toHaveText(/Completed/, { timeout: 90_000 })`. Never `waitForTimeout`.

## 11. Coverage
- 80% lines, functions, branches and statements on `lib/**` (DESIGN §10), measured over unit and integration tests together (`pnpm test:coverage`) and enforced by the Vitest thresholds in `vitest.config.mts` since the Phase 1 exit (T1.7, earlier than the engine): below 80%, `pnpm test:coverage` exits 1.
- Excluded: tests, migrations, type files (`lib/**/types.ts`).
- `app/`, `components/` and `features/` are covered by e2e, visual and accessibility checks; logic-heavy hooks also get unit tests.
- Coverage without assertions does not count; reviewers check that tests assert behaviour.

## 12. CI pipeline (GitHub Actions)
```yaml
# .github/workflows/ci.yml (outline; pin the current major of each action when writing it)
on: { pull_request: {}, push: { branches: [main] } }
concurrency: { group: "ci-${{ github.ref }}", cancel-in-progress: true }
jobs:
  quality:                      # lint, typecheck, unit + integration with coverage, token check
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v4
      - uses: pnpm/action-setup@v4                      # pnpm version from package.json "packageManager"
      - uses: actions/setup-node@v4
        with: { node-version-file: .nvmrc, cache: pnpm }
      - run: pnpm install --frozen-lockfile
      - run: pnpm lint
      - run: pnpm typecheck
      - run: pnpm test:coverage
      - run: pnpm check:tokens
  build:                        # needs: quality · same setup · pnpm build · upload .next as an artefact
  e2e:                          # needs: build · same setup · download .next
    steps:
      - uses: actions/cache@v4
        with: { path: ~/.cache/ms-playwright, key: "playwright-${{ runner.os }}-${{ hashFiles('pnpm-lock.yaml') }}" }
      - run: pnpm exec playwright install --with-deps chromium   # on a cache hit: pnpm exec playwright install-deps chromium
      - run: pnpm test:e2e
      # on failure: upload playwright-report/ and test-results/ (7-day retention)
```
- PR CI needs no secrets (mock, PGlite, inline). Required checks before merge: `quality`, `build`, `e2e`.
- `nightly.yml`: `pnpm test:e2e:all` (Chromium, Firefox, WebKit) with the extra widths, quarantined tests (§13), and `pnpm smoke:live` when the `ANTHROPIC_API_KEY` secret exists (protected environment, `MAX_REPLICA_COST_USD=0.10`).
- Caches: the pnpm store through `setup-node`; Playwright browsers keyed on the lockfile (the Playwright version lives there).

## 13. Flaky-test policy
- Vitest runs with zero retries. A unit or integration test that fails intermittently is a determinism bug: fix it in the same PR or revert the change that caused it.
- Playwright retries twice in CI; a test that passes only on retry is reported as flaky.
- A flaky e2e test is tagged `@quarantine` in its title within 24 hours, gets an issue with an owner and the trace, and is excluded from the required job (`--grep-invert @quarantine`) while the nightly keeps running it. Fix or delete it within 7 days; at most three tests may be quarantined at once.
- Banned in every test: `waitForTimeout` and sleeps, order dependence, shared mutable state across tests, real network, the real clock in engine tests.
- Traces are recorded on the first retry and screenshots on failure, kept 7 days.

## 14. Live smoke test (`scripts/smoke-live.ts`)
Mock tests cannot prove that the real provider accepts our schemas, that prompt caching engages, or that cost accounting matches the bill. The smoke test does, on a run small enough to be cheap.
1. **Run** `pnpm smoke:live` with `ANTHROPIC_API_KEY` set (local mode: in-memory PGlite, inline driver, Anthropic), or `pnpm smoke:live -- --target https://<deployment>` to drive a deployment through its API (pass `SMOKE_ACCESS_CODE` when the gate is on) **(doc decision)**.
2. **Configuration**: example 1 trimmed to 8 agents × 2 rounds × 1 replica with auto-report, a four-question PSM panel on the same 8 agents, one interview turn; `MAX_REPLICA_COST_USD=0.10` as a hard cap.
3. **Assertions**: every stage reaches ready or completed; no `LLM_OUTPUT_INVALID` failure after repair (warnings are counted and printed); at least one round-2 agent call shows `cacheReadTokens > 0` (persona prefix ≥ 512 tokens, inside the 5-minute cache window); total cost > 0, ≤ the cap and equal to the displayed run cost to $0.0001; the report has at least one validated quote (a run this small may have fewer than ten eligible posts); the interview stream delivers text and the transcript persists.
4. **Output**: a table per stage (calls, tokens, cache hits, cost, time) and exit code 1 on any failed assertion. Expected cost is a few cents; record the measured figures in `docs/MEMORY.md` after the first runs.

**Required** before merging changes to `lib/ai/**`, prompt builders, LLM schemas, `lib/config/models.ts` or model ids; after upgrading `ai`, `@ai-sdk/*`, `@openrouter/ai-sdk-provider` or `zod`; before each production release and after each production deploy (`DEPLOYMENT.md` §9). Optional nightly. Never part of PR CI.

## 15. Doc decisions in this file
Script names and definitions (§3); two Vitest projects and the `server-only` stub (§4.1); database isolation styles (§4.2); port 3100, one CI worker, `next start` in CI (§4.3, §10); `happy-dom` for component tests (§2); injectable resolver and address policy for URL fetching (§5); additional pipeline assertions and the multi-batch test (§7); `--target` mode and `SMOKE_ACCESS_CODE` for the smoke test (§14).
