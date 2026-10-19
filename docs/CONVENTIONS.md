# Parallel World Simulator — Conventions

Status: **v1.0** (2026-10-18) · Applies the owner's global engineering rules (coding style, testing, security, web) to this repository and adds PWS-specific rules. `docs/design/DESIGN.md` wins on behaviour; this file wins on how code is written; `UI_DESIGN_SYSTEM.md` wins on look and interaction.
Read with: `ARCHITECTURE.md` (layers, data flow), `FOLDER_STRUCTURE.md` (where files go), `TESTING.md` (how to prove it works).
**(doc decision)** marks a rule DESIGN does not state; all are listed in §18.

---

## 1. TypeScript
- `typescript ^5` only. TypeScript 7.x ships no JavaScript compiler API and breaks typescript-eslint, so never run `pnpm add typescript@latest`.
- `strict: true` (scaffold). Add **(doc decision)**: `noUncheckedIndexedAccess`, `noImplicitOverride`, `noImplicitReturns`, `noFallthroughCasesInSwitch`. `exactOptionalPropertyTypes` stays off (friction with library types).
- No `any` (`@typescript-eslint/no-explicit-any: error`); external data enters as `unknown` and leaves a Zod parse typed. No non-null `!` outside tests.
- Type-aware lint rules **(doc decision)**: `no-floating-promises`, `no-misused-promises`, `await-thenable`, `switch-exhaustiveness-check`, `only-throw-error`, `consistent-type-imports`.
- No TS `enum`. Use `as const` tuples and derived unions (the pattern in `lib/config/env.ts`); database enums are Drizzle `pgEnum`s with types derived from them.
- Model states as discriminated unions (`{ status: "running"; progress } | { status: "failed"; error }`) and finish every `switch` over them exhaustively (`assertNever`).
- `readonly` on props, DTO fields and arrays (`readonly T[]`); config objects use `as const satisfies …`.
- Explicit return types on exported functions; route handlers return `Promise<Response>`.
- `type` for data shapes and unions; `interface` for contracts with several implementations (`JobDriver`, `AiClient`, `ProgressReporter`).
- Always `await` or return a promise; no `.then()` chains; bounded fan-out goes through the per-step limiter, never an unbounded `Promise.all` over agents.
- Time: `Date` inside server code, ISO 8601 strings at API and prop boundaries, simulated time as round + offset formatted by `lib/utils/format.ts` ("Day 3 · 09:40"). Engine code gets the current time only from `ctx.clock`.
- Money: USD as numbers, rounded to 6 decimals when stored, formatted only for display.
- AI SDK 7 names only: `instructions` (not `system`), `isStepCount` (not `stepCountIs`), `onEnd` (not `onFinish`), `generateText({ output: Output.object({ schema }) })` with `result.output` (`generateObject` is deprecated); every call sets `maxOutputTokens` (the provider otherwise sends 128,000) and goes through `structuredCall` or the stream helper in `lib/ai`.

## 2. Immutability
- Never mutate inputs, props, arguments, SWR cache data or module state. Return new values: spreads, `map`/`filter`, `toSorted`, `toReversed`, `toSpliced`, `with`, and `structuredClone` for deep copies.
- `readonly` types make accidental mutation a compile error.
- The only exception **(doc decision)**: a function may fill a value it created itself (a local accumulator, a typed array in metric maths) before returning it, as long as that value never escapes in a mutable form. Shared or received objects are never written.
- Repositories return fresh objects; an update is a repository call that returns the updated row.
- Module-level mutable state is limited to the documented caches: the env cache (`lib/config/env.ts`), the DB handle on `globalThis` (`lib/db/client.ts`) and the job driver on `globalThis` (`lib/jobs/runtime.ts`, so every request shares the inline queue). Anything per run or per request is created per step or per request (ARCHITECTURE §5).

## 3. Simplicity
- KISS: the simplest design that meets the spec; clarity over cleverness.
- DRY: one source for every rule. Request schemas are shared by forms, server actions and route handlers; the price table lives only in `lib/ai/cost.ts`; limits live only in `lib/config/limits.ts`.
- YAGNI: build what `REQUIREMENTS.md` marks MVP; "Later" items go to `docs/ROADMAP.md`, not into speculative abstractions.
- Prefer an installed, battle-tested library over hand-rolled code (Zod, SWR, jose, `uuid`, the AI SDK); check the pinned stack in DESIGN §2.4 before adding a dependency, and pin fast-moving packages (`ai`, `@ai-sdk/*`, `inngest`, `shadcn`) to exact versions when upgrading.

## 4. Error handling
### 4.1 Policy
Never swallow an error. Every `catch` does one of three things: rethrows; converts into a typed error with `cause`; or records it (structured log with context **and** a user-visible state: a job event, an error status, an `ApiResult` error). Empty catches fail lint (`no-empty`). Fallbacks are allowed only where the spec defines them (an invalid agent turn becomes `none`, an unverifiable quote is dropped) and they are always logged and counted.

### 4.2 Where to use Result and where to throw (doc decision)
| Layer | Expected failures (business outcomes) | Unexpected failures (infrastructure, bugs) |
|---|---|---|
| `lib/engine/**`, `lib/ai/**` | return `Result<T, EngineFailure>`: `COST_CAP_REACHED`, `CANCELLED`, `GUARDRAIL_FAILED`, `LLM_OUTPUT_INVALID` (after one repair retry), `STEP_BUDGET`. Callers must handle both branches. | throw an `AppError` subclass with `retryable` set (DB down, provider 5xx after retries) |
| `lib/jobs/**` step wrappers | translate a failure `Result` into an outcome (`completed_partial` with reason, `cancelled`) | rethrow: unknown errors are retried (assumed transient); `AppError` with `retryable: false` becomes `NonRetriableError`; rate limits become `RetryAfterError` |
| Route handlers (`withRoute()`) | map `Result` failures and `AppError` to the envelope (§4.3) | unknown → `INTERNAL` with a generic message; full error, stack and request id logged |
| Server actions | return `ApiResult<T>`, the same envelope as routes (API.md §7); never throw to the client | same mapping as routes |

Call `redirect()` and `notFound()` outside `try` blocks: they work by throwing.

### 4.3 AppError hierarchy and envelope codes

> Canonical base classes: `ValidationError`, `NotFoundError`, `ConflictError` (with subclass `InvalidStateError`), `LimitExceededError`, `UpstreamAiError`, `UpstreamDbError`, `UnauthorizedError`, `InternalError` — one per wire code in API.md §9.1. `lib/utils/errors.ts` defines exactly these names.
`lib/utils/errors.ts` defines `AppError` (`code`, safe `message`, `status`, `retryable`, optional `details`, standard `cause`) and one subclass per row. The codes and `details` shapes are API.md §1.2, which is authoritative for the wire format; the classes are this file's mapping onto them **(doc decision)**. Finer internal `AppError` subclasses (for example `PayloadTooLargeError`, `UrlFetchError`, `RateLimitedError`, `CostCapError`) map onto the eight wire codes in API.md §9.1, which wins wherever the two tables differ. Background-job failures never become HTTP errors: they set the aggregate to `failed` with `ErrorInfo` and write an `error` job event.

| Class | Code | HTTP | Retryable | Raised when (`details`) |
|---|---|---|---|---|
| `ValidationError` | `VALIDATION` | 400 | no | Zod rejects a body, params, query or form; unsupported file type; blocked or unfetchable URL; event outside the schedule; bad cursor (`{ issues: { path, message, code }[] }` or `{ reason }`) |
| `NotFoundError` | `NOT_FOUND` | 404 | no | the id does not exist or belongs to another scenario |
| `ConflictError` | `CONFLICT` | 409 | no | transition not allowed in the current state, duplicate seed, delete while jobs are active (`{ reason, status? }`) |
| `LimitExceededError` | `LIMIT_EXCEEDED` | 413 · 422 · 429 | no | byte caps · domain limits including the cost caps · run queue full (`{ limit, max, actual? }`) |
| `UpstreamAiError` | `UPSTREAM_AI` | 502 · 503 | `provider_unavailable` only | `output_invalid` (502: invalid model output after the repair, no fallback) · `provider_error` (502: rejected request) · `provider_unavailable` (503: outage or retries spent) · `provider_not_configured` (503: no key for a live start) (`{ provider, reason, retryAfterMs? }`) |
| `UpstreamDbError` | `UPSTREAM_DB` | 503 | yes | database unreachable, pool timeout, serialisation failure after retry |
| `UnauthorizedError` | `UNAUTHORIZED` | 401 | no | access gate on and the cookie is missing, expired or invalid; wrong access code |
| `InternalError` | `INTERNAL` | 500 · 503 | — · yes | anything unexpected (logged with the request id) · the job could not be enqueued (`{ reason: "job_enqueue_failed" }`) |

```ts
// Wire shapes (lib/utils/api.ts, API.md §1.1). The health route already answers in this envelope (T1.0); T3.1 adds the full report.
type ApiOk<T> = { ok: true; data: T };
type ApiErr = { ok: false; error: { code: ApiErrorCode; message: string; details?: unknown } };
type ApiResult<T> = ApiOk<T> | ApiErr;   // routes and server actions; every response also carries `x-request-id`
```
Engine `Result` failures stay internal (`COST_CAP_REACHED`, `STEP_BUDGET`, `CANCELLED`, `GUARDRAIL_FAILED`, `LLM_OUTPUT_INVALID`); commands and jobs translate them (for example a cost estimate above the cap becomes `LIMIT_EXCEEDED` with `limit: "group_cost_cap"`).

### 4.4 Messages
User-facing messages are plain words that say what happened and what to do next ("This address can't be fetched", "File too large (max 4 MB)"). No stack traces, internal ids, IP addresses or provider names in messages; the request id (from `x-request-id`) is shown in a details disclosure. Operators get the full error in the logs.

## 5. Zod at every boundary
| Boundary | Where | Schema | On failure |
|---|---|---|---|
| Environment | `lib/config/env.ts` | `RawEnvSchema` + cross-field rules | `EnvValidationError` listing names, never values |
| API body, params, query | route handlers and commands | `features/<area>/schemas.ts` (body schemas named as in API.md §3) | 400 `VALIDATION` with `details.issues` |
| Server action input | `features/<area>/actions.ts` → commands | the same schemas (FormData → object → parse) | `ApiResult` with `VALIDATION` |
| Job event payloads | first line of every job handler | `lib/jobs/events.ts` (API.md §6.1) | non-retriable failure |
| LLM output | `lib/ai/structured.ts` (`structuredCall`, ENGINE §0.2) | `XLLMSchema` sent to the model, `normalizeX`, then `XSchema` | one repair call with the issues, then the purpose's fallback (status `fallback`) or `UpstreamAiError` (`output_invalid`); provider failures never fall back |
| JSONB columns | repositories, on write and on read | `lib/engine/schemas` | write: validation error; read: `INTERNAL` (corrupt data) |
| Uploads and URL fetches | `lib/ingest` | metadata schemas | 413 `LIMIT_EXCEEDED` or 400 `VALIDATION` with a `reason` |
| Client fetch results | `features/<area>/hooks.ts` | the envelope discriminator only; types from the shared schemas **(doc decision)** | error state with retry |

**Two schema layers for model output** (ENGINE §0.3). Anthropic structured outputs reject numeric `minimum`/`maximum`, string length limits, most array bounds and recursion, so every model-produced shape has a wire schema `XLLMSchema` (all keys required, `.nullable()` instead of `.optional()`; no `.min`, `.max`, `.int`, `.length`, `.regex` or `z.record`, use `{ key, value }[]`; enums allowed; at most 16 nullable or union fields; no recursion; human ranges in `.describe("number from -1 to 1")`), a domain schema `XSchema` with the full constraints, and a bridge `normalizeX(raw, ctx)` that is deterministic and total for any wire-valid input (trim, clamp, truncate, drop invalid items, fill defaults, map short refs to ids) before `XSchema.parse`. Keep wire schemas shallow and small.
Zod 4 helpers: map `error.issues` to `details.issues` (`path` joined with dots, `message`, `code`) for API errors; `z.prettifyError()` for logs. Schema files export `XSchema` and `type X = z.infer<typeof XSchema>`.

## 6. Naming
- File, folder, route and identifier rules are in `FOLDER_STRUCTURE.md` §11.
- Functions are verbs (`createRunGroup`, `estimateRunCost`, `rankFeed`); booleans start with `is`, `has`, `should` or `can`; constants are `UPPER_SNAKE_CASE`; types and components are `PascalCase`; hooks start with `use`.
- Use the domain words from `GLOSSARY.md` consistently: scenario, seed, world, segment, agent, run group, replica, round, batch, exposure, narrative, evidence pack, panel. No synonyms in code ("simulation" means the whole run group only in UI copy).
- Abbreviations only when universal: `id`, `url`, `llm`, `psm`, `rng`, `db`, `ai`.

## 7. Imports and modules
- Use `@/` for anything outside the current module folder; relative imports only inside a module (`./x`, at most one `../` within it).
- Order with a blank line between groups: `node:` built-ins, packages, `@/` internal, relative (the scaffold's style).
- `import type` for type-only imports.
- Barrels only where they are the public API: `lib/engine/index.ts`, `lib/engine/schemas/index.ts`, `lib/db/schema/index.ts` (drizzle-kit entry), `lib/db/repositories/index.ts`, `lib/templates/index.ts`, `lib/utils/index.ts` (`cn` only). Elsewhere import the file.
- Named exports only; default exports only where Next.js or a tool requires them (`page`, `layout`, `loading`, `error`, `not-found`, config files).
- No circular imports. Layer rules: ARCHITECTURE §4.2, enforced as in §8.2 there.

## 8. Server and client components
- Server Components by default; `"use client"` only for interaction (forms with state, SWR hooks, charts, the force graph, dialogs, theme toggle, chat). Keep client islands small; pass plain JSON props.
- Client code never imports `lib/db`, `lib/jobs`, `lib/ai`, `lib/ingest`, `lib/config/env`, `lib/config/version` or feature `commands.ts`/`queries.ts` (lint-enforced). Only `NEXT_PUBLIC_APP_NAME` reaches the client bundle.
- Next.js 16 request APIs are async: `await params`, `await searchParams`, `await cookies()`, `await headers()`.
- Data components never fetch on the client what the server can pass as props; `react-force-graph-2d` loads through `next/dynamic` with `ssr: false` inside a client wrapper.
- `"use server"` files export only async functions; every action validates its input before doing anything else.

## 9. Data fetching patterns
- **Do** load initial page data in Server Components through `features/<area>/queries.ts`, which calls `await connection()` and then repositories or the engine facade.
- **Do** poll live data with SWR in `features/<area>/hooks.ts`: `fallbackData` from the server DTO, `refreshInterval` of `POLL_INTERVAL_MS` (2,500) while non-terminal and 0 at terminal states, `keepPreviousData: true`, plus the back-off, hidden-tab pause and ETag/304 rules of API.md §1.4. Keep the previous render while refetching (UI §10.5).
- **Do** mutate through server actions (forms) or route handlers (uploads, streams, programmatic clients); both call the same command in `features/<area>/commands.ts` (API.md §7); creates carry a `requestId` for idempotent replays (API.md §1.5).
- **Don't** call your own `/api/*` from a Server Component, cache pages (`cacheComponents: false`), use `export const dynamic`, or keep server data in a client store.
- Put shareable view state in the URL (hub tab, filters, replica, cursor).

## 10. Styling
- Tokens only (`UI_DESIGN_SYSTEM.md` §3 and §10.2): no hex, `rgb()`, `hsl()` or `oklch()` literals outside the scope blocks of `app/globals.css`; no inline colours except `var(--…)`; no `dark:` colour variants (tokens swap with the theme).
- Tailwind v4: tokens are mapped with `@theme inline`; the default palette and type scale are removed (`--color-*: initial`, `--text-*: initial`), so `bg-slate-100` or `text-3xl` do not compile, by design. No arbitrary colour values (`bg-[#…]`); arbitrary sizes need a comment.
- Spacing, radius and elevation come from the scales in UI §3.6 (4 px base; `gutter`, `stack`, `section` steps; radius by material; `shadow-sheet`, `shadow-float`, `shadow-overlay`).
- shadcn: generate into `components/ui/` with the CLI, re-theme per UI §5.0 (for example `text-white` → `*-foreground`), keep product logic out of `components/ui/`, and note re-theme edits in a header comment.
- Charts: SVG and Recharts use raw scope variables (`stroke="var(--viz-cat-3)"`); canvas uses `useChartColors`.
- Fonts come from `app/fonts.ts` (next/font). Three families are a documented exception to the two-family guideline: display and text serif, UI sans, and a mono reserved for readouts, ids, costs and logs.
- Motion animates `transform` and `opacity` only, with token durations; `prefers-reduced-motion` collapses it to opacity.
- Merge classes with `cn()` from `@/lib/utils`; Prettier with `prettier-plugin-tailwindcss` orders them. Any token change must pass `pnpm check:tokens`.

## 11. Accessibility checklist (WCAG 2.2 AA; UI §9, NFR-18)
- [ ] Semantic landmarks (`header`, `nav`, `main`), one `h1` per page, no skipped heading levels, `lang="en"`, skip link first.
- [ ] Every flow works by keyboard, including the graph, the feed and charts; focus is visible (2 px ring) and never hidden under the sticky masthead.
- [ ] Targets ≥ 24 × 24 px, ≥ 44 × 44 px on coarse pointers.
- [ ] Text contrast ≥ 4.5:1 and UI contrast ≥ 3:1 in both themes and inside observatory surfaces.
- [ ] Colour is never the only signal (sentiment and status carry a label or icon).
- [ ] Every chart has a finding title, a base line and a table twin.
- [ ] Forms: visible labels, errors linked with `aria-describedby`, the reason shown next to a disabled primary action.
- [ ] Live updates are announced politely at most once per completed round; scroll position never moves.
- [ ] Route changes move focus to `main` and announce the page title.
- [ ] Reduced motion and forced colours work; content reflows at 320 px and survives 200% zoom.
- [ ] axe reports no serious or critical violations on the route in either theme (`tests/e2e/a11y.spec.ts`).

## 12. Logging
- Use `logger` (or `createLogger(scope)`) from `@/lib/utils/logger`; `console.*` is banned elsewhere (`no-console`, allowed only in `lib/utils/logger.ts` and `scripts/**`).
- One JSON line per event with the fields in ARCHITECTURE §11; log at boundaries (request end, step end), never inside per-agent loops.
- Reserved head names: every line starts with `ts`, `level`, `scope`, `msg`, `env` and `version`; a field with one of those names is written as `field_<name>`.
- Levels: `error` (needs action), `warn` (degraded, handled), `info` (lifecycle), `debug` (development detail, off in production).
- Never log secrets, env values, cookies, request bodies, seed text, prompts, completions or URLs with query strings; the logger redacts sensitive keys anyway.
- Errors: `logger.error(message, { err, code, subject })` with the serialised cause chain.
- Messages users should see go to `job_events` through `progress.log` in plain words; logs are for operators.

## 13. Feature flags via environment
- A flag is an env var declared in `lib/config/env.ts` with a safe default (off) and read only through `env`/`getEnv()`. Reading `process.env` elsewhere fails lint (`no-restricted-properties` on `process.env`, allowed only in `lib/config/**`, root config files, `scripts/**` and the test setup files `tests/setup/**` and `tests/integration/setup.ts`) **(doc decision)**.
- Current switches: `ACCESS_CODE` (gate), `LOG_PROMPTS`, `AI_PROVIDER=mock` (mock mode with a visible banner), and the temporary `USE_FIXTURES` (UI lane only, removed in T4.7).
- Every flag is listed in ARCHITECTURE §9.2, `.env.example` and the Settings page; a temporary flag names its removal task; tests cover both states.
- No client-side flags.

## 14. Git
### 14.1 Commit messages (conventional commits)
`<type>(<scope>): <imperative summary>`; the scope is optional. Types: `feat`, `fix`, `refactor`, `docs`, `test`, `chore`, `perf`, `ci`. Scopes: `engine`, `jobs`, `ai`, `db`, `api`, `ingest`, `ui`, `reports`, `interviews`, `templates`, `harness`, `docs`, `deps`, `ci`. Subject ≤ 72 characters, no trailing period. The body explains why, then what. Footers: `Refs: T2.6`, `ADR: ADR-0007`, `BREAKING CHANGE: …`. One logical change per commit; during the build, one commit per plan task and milestone tags after phases 0, 2, 4, 5 and 7. Attribution trailers follow the harness configuration; do not add or strip them by hand.
Examples: `feat(engine): add bounded-confidence stance update`, `fix(ingest): re-validate redirect targets against the IP policy`, `docs: add architecture, conventions and testing guides`.

### 14.2 Branches
`<type>/<task-id>-<short-kebab-summary>`, for example `feat/t2-6-round-engine`, `fix/t3-2-upload-magic-bytes`, `docs/architecture-v1`; without a task id, `<type>/<summary>`. `main` is the integration branch. The build session commits locally and does not push (DESIGN §0); afterwards changes reach `main` through pull requests with the CI checks required (TESTING §12).

### 14.3 Pull request checklist
- [ ] The spec changed first if behaviour changed (§17), with links to the spec diff and, for a decision, the ADR.
- [ ] Tests were written first and cover the change (unit, integration, e2e for user-visible flows); coverage on `lib/**` ≥ 80%.
- [ ] `pnpm lint`, `pnpm typecheck`, `pnpm test`, `pnpm test:integration`, `pnpm build` pass; `pnpm test:e2e` when UI or API changed; `pnpm check:tokens` when tokens changed.
- [ ] No secrets, no `console.*`, no commented-out code, no TODO without a task id.
- [ ] Files ≤ 800 lines, functions ≤ 50 lines, nesting ≤ 4.
- [ ] Layer rules respected (lint clean); no new dependency without a reason in the description.
- [ ] Errors handled per §4; inputs validated per §5; user messages per §4.4.
- [ ] Accessibility checklist (§11) for UI changes; screenshots at 390, 768 and 1280 in light and dark.
- [ ] Docs, CHANGELOG and codemaps updated; `docs/MEMORY.md` if a durable lesson was learned.
- [ ] Live smoke test run when `lib/ai/**`, prompts, LLM schemas or model ids changed (TESTING §14).
- [ ] Security review for ingest, API, access gate, env or headers changes; `/security-scan` when `.claude/` settings, hooks, agents, skills or secrets handling changed.

## 15. Definition of Done
A change is done when all of these hold:
1. **Spec**: DESIGN or the owning spec (`REQUIREMENTS`, `DATA_MODEL`, `API`, `ENGINE`, `UI_DESIGN_SYSTEM`, this file) describes the new behaviour; an ADR exists if a decision changed.
2. **Tests first**: a failing test preceded the implementation; unit and integration tests pass; e2e covers any user-visible flow; coverage on `lib/**` ≥ 80%.
3. **Gates green**: `pnpm lint` · `pnpm typecheck` · `pnpm test` · `pnpm test:integration` · `pnpm test:e2e` · `pnpm build` (together `pnpm check`, plus `pnpm check:tokens` for token edits).
4. **Docs**: affected docs updated in the same commit; CHANGELOG entry; codemaps regenerated after structural changes (`update-knowledge` skill); `docs/MEMORY.md` updated for durable lessons.
5. **Review**: reviewer agent (`pws-reviewer` or `code-reviewer`) reports no open CRITICAL or HIGH findings; security review for sensitive surfaces (§14.3).
6. **Live check**: smoke test passed when the AI layer or prompts changed.
7. **Commit**: conventional message, no secrets, clean tree.

## 16. Model routing for AI-assisted work
How to staff work on this repository with Claude models (the master plan §4 is the canonical table during the build). This is separate from the runtime model roles of the app (`AI_MODEL_AGENT`, `AI_MODEL_ANALYST`, `AI_MODEL_WRITER`, ARCHITECTURE §9.2).

| Work | Model tier | Notes |
|---|---|---|
| Planning, spec and DESIGN changes, ADRs, architecture decisions, cross-cutting refactors, hard root-cause analysis | deepest reasoning tier available (Fable 5.1 or Opus 5.5) | produces the plan and specs other agents implement |
| Engine, jobs, AI layer, API implementation; engine code review | Opus 5.5 | TDD skill loaded; systematic debugging when stuck |
| Security review (ingest, API, gate, headers) | Opus 5.5 (`security-reviewer`) | before merge |
| UI pages and components | Opus 5.5 for key pages, Sonnet 5.5 for simpler ones | load the frontend-design, ui-ux-pro-max and dataviz skills |
| Tests, fixtures, templates, docs, mechanical edits, routine review | Sonnet 5.5 | |
| Lookups, renames, formatting, log triage | Haiku 5.5 | cheap, frequent |

Rules: plan with the deep tier, implement from Markdown specs with Opus or Sonnet, and route back to the deep tier when an implementer finds a spec gap or a decision is needed. Reserve the last 20% of a context window for small, single-file work.

## 17. Docs-first rule
When behaviour changes, the documentation changes first: update DESIGN (scope, architecture, decisions) or the owning spec in the same branch, ahead of the code commit, and link that diff in the commit or PR description. A decision change also gets an ADR in `docs/DECISIONS/`. If code and a spec disagree, one of them is a bug: decide which, fix the spec first if the spec is wrong, then the code. Derived documents never silently diverge from DESIGN: when they conflict, fix the derived document (DESIGN header).

## 18. Doc decisions in this file
Extra tsconfig flags and type-aware lint rules (§1); the self-built-value exception to immutability (§2); the Result-versus-throw split and job error mapping (§4.2); the mapping of `AppError` classes onto the API.md codes (§4.3); envelope-only parsing in client hooks (§5); `process.env` restricted to config modules (§13); branch name format (§14.2).
