# Parallel World Simulator — Deployment and Operations Runbook

Status: **v1.0** (2026-10-18, checked against `lib/config/env.ts` 2026-10-28) · Implements DESIGN §11 and the platform constraints C1–C3 in `REQUIREMENTS.md`. DESIGN wins on any conflict.
Audience: whoever deploys or operates PWS (the release manager or the `pws-release-manager` agent). Architecture background: `ARCHITECTURE.md` (§7 jobs, §9 configuration, §10 security, §12 failure modes).
**(doc decision)** marks a choice DESIGN does not make; all are listed in §12.

---

## 1. Topology
| Part | Service and plan | Notes |
|---|---|---|
| App | Vercel **Pro** project, Fluid compute, Node.js 22.x or 24.x | one Next.js deployment; `/api/inngest` runs job steps |
| Database | Supabase Postgres (Pro recommended) | app uses the transaction pooler (6543); migrations use the session pooler (5432) |
| Jobs | Inngest through the Vercel Marketplace | Free to start; Pro when several run groups run at once |
| LLM | Anthropic API (dedicated workspace with a spend limit) | models per role from env |

Put the Vercel function region next to the Supabase region (for example Vercel `iad1` with Supabase `us-east-1`; set it in Vercel project settings, `vercel.json` does not pin a region) **(doc decision)**: every step makes several database round trips.

## 2. Prerequisites
- **Vercel Pro** team. Hobby is for non-commercial use only, caps functions at 300 s and allows daily cron only, so it is not an option for the team.
- **GitHub** repository with the project pushed (the build session itself never pushes).
- **Supabase** project. Free projects pause after one week of inactivity and are limited to 500 MB, so use Pro ($25/month) for the team.
- **Inngest** via the Vercel Marketplace. Free: 50k executions per month and 5 concurrent steps account-wide; runs slow down rather than fail when the limit is reached, and execution pauses at the monthly quota. Pro ($99/month): 100 concurrent steps and 1M executions (re-check pricing before budgeting).
- **Anthropic** API key from a workspace with a monthly spend limit.
- Local tooling: Node 22.x or 24.x (`engines.node` is `>=22.12.0 <25`), pnpm 9.15 (pinned in `packageManager`), Git; the Vercel CLI is optional (`pnpm dlx vercel@latest`).
- Owner confirmations before the first production deploy: the caps of ADR-0024 (`MAX_REPLICA_COST_USD` 2.00, `MAX_RUN_GROUP_COST_USD` 10.00, `MAX_CONCURRENT_RUNS` 3; REQUIREMENTS Q2) and the access code to share with the team.

## 3. Environment variables by Vercel environment
Full semantics and defaults: ARCHITECTURE §9.2. Environment-variable changes take effect only after a redeploy.

| Variable | Production | Preview | Local development | Sensitive |
|---|---|---|---|---|
| `DATABASE_URL` | production project, **transaction pooler** (6543) | staging project, transaction pooler | unset (PGlite) or a dev project | yes |
| `DIRECT_URL` | production project, **session pooler** (5432) | staging project, session pooler | dev project when used | yes |
| `JOB_DRIVER` | `inngest` | `inngest` (branch environments) or `inline` with mock | `inline` (default) or `inngest` | no |
| `INNGEST_EVENT_KEY`, `INNGEST_SIGNING_KEY` | set by the integration | set by the integration | not needed (`INNGEST_DEV=1` instead) | yes |
| `AI_PROVIDER` | `anthropic` (set it explicitly) | `mock` by default **(doc decision)** | inferred from keys, else mock | no |
| `ANTHROPIC_API_KEY` | production key | separate low-limit key, only if previews go live | your own key, optional | yes |
| `AI_MODEL_AGENT`, `AI_MODEL_ANALYST`, `AI_MODEL_WRITER` | defaults (`claude-haiku-5-5`, `claude-sonnet-5-5`, `claude-sonnet-5-5`) | defaults | defaults | no |
| `AI_CONCURRENCY` | `12` | `8` | `12` | no |
| `MAX_REPLICA_COST_USD` | `2.00` (ADR-0024) | `0.50` | default | no |
| `MAX_RUN_GROUP_COST_USD` | `10.00` (ADR-0024) | `2.00` | default | no |
| `MAX_CONCURRENT_RUNS` | `3` (ADR-0024; keep ≤ 3 on Inngest Free) | `1` | default | no |
| `MAX_AGENTS`, `MAX_ROUNDS`, `MAX_REPLICAS` | `300`, `30`, `7` | lower if you like | defaults | no |
| `ACCESS_CODE` | set: ≥ 12 random characters, shared out of band | set | unset | yes |
| `LOG_PROMPTS` | `false` | `false` | optional `true` | no |
| `LOG_LEVEL` | `info` | `info` | `debug` when debugging jobs | no |
| `NEXT_PUBLIC_APP_NAME` | unset | optional, e.g. `PWS (preview)` | unset | no |

Other variables the schema (`lib/config/env.ts`) accepts, all optional with zero-setup defaults: `DATABASE_DRIVER` (`postgres` or `pglite`; inferred from `DATABASE_URL`), `PGLITE_DIR` (default `./.data/pglite`), `INNGEST_DEV`, `OPENAI_API_KEY` and `OPENROUTER_API_KEY` (for `AI_PROVIDER=openai|openrouter`), `AI_MODEL_PRICES_JSON` (price overrides per model), and the tunables of `ENV_TUNABLES` in `lib/config/limits.ts` (`MAX_QUEUED_RUNS` 28, `AI_MAX_RETRIES` 3, `AI_CALL_TIMEOUT_MS` 60000, the three temperatures, `MAX_SEED_CHARS` 300000, `MAX_SEEDS` 20, `MAX_ENTITIES` 2000, `CHUNK_TOKENS` 3000, `CHUNK_OVERLAP_TOKENS` 200, `DEFAULT_MAX_ACTIVE_PER_ROUND` 40, `FEED_HALF_LIFE_HOURS` 12). On Vercel the schema refuses `pglite`, refuses `JOB_DRIVER=inline` with a live provider, and requires both Inngest keys with `JOB_DRIVER=inngest`. `ACCESS_CODE` must be at least 12 characters. `NEXT_PUBLIC_APP_NAME` is read by `lib/config/app.ts`, outside the schema. `INNGEST_SIGNING_KEY_FALLBACK` is read by the Inngest SDK itself during key rotation.

## 4. First deploy, step by step
1. **Supabase project.** Create it in the chosen region with a strong database password. In **Connect**, copy two strings:
   - **Transaction pooler** (`aws-<n>-<region>.pooler.supabase.com:6543`, user `postgres.<project-ref>`) → `DATABASE_URL`. The app connects with `prepare: false` because this mode has no prepared statements, no `LISTEN/NOTIFY` and no session state (the UI polls instead).
   - **Session pooler** (same host, port **5432**, IPv4 on every plan) → `DIRECT_URL`, used only by migrations. Do not use the direct host `db.<ref>.supabase.co`: it is IPv6-only without the paid IPv4 add-on, and Vercel builds connect over IPv4.
   URL-encode special characters in the password and append `?sslmode=require` to both strings (postgres.js reads `sslmode` from the URL; confirm on the first connection). PWS never uses the Supabase client or the anon key, so in **Settings → API** remove `public` from the exposed schemas or disable the Data API; as defence in depth the migrations enable row-level security with no policies on every table (the app's `postgres` role owns the tables and is unaffected) **(doc decision; coordinate with DATA_MODEL.md)**.
2. **Vercel project.** Import the GitHub repository; the framework preset is Next.js; root directory `/`. In **Settings → General** choose Node.js **22.x** or **24.x** (Vercel runtime 22 or 24). `engines.node` in `package.json` overrides the dashboard; it is `">=22.12.0 <25"`, so Vercel picks the newest supported major within that range **(doc decision)**. Fluid compute is on by default for new projects; keep it on.
3. **`vercel.json`** (repository root):
   ```json
   {
     "$schema": "https://openapi.vercel.sh/vercel.json",
     "framework": "nextjs",
     "installCommand": "pnpm install --frozen-lockfile",
     "buildCommand": "pnpm db:migrate && pnpm build"
   }
   ```
   `maxDuration` is set in code per route (`/api/inngest` and `/api/interviews` 300 s, the seeds route 60 s, everything else 30 s; API.md §2), which takes precedence over `vercel.json` and travels with the route. `pnpm db:migrate` applies the committed migrations over `DIRECT_URL`, always refuses a port-6543 URL, and on Vercel fails the build when PGlite is selected or `DIRECT_URL` is missing **(doc decision)**, so a deployment never goes live against an unmigrated database. Under `DATABASE_DRIVER=pglite` it is a logged no-op, because the PGlite client migrates its directory on first use.
4. **Inngest.** Vercel → **Marketplace → Inngest → Install**, choose the plan, connect the project for Production and Preview. The integration sets `INNGEST_EVENT_KEY` and `INNGEST_SIGNING_KEY` and re-syncs the app on every deploy. If Deployment Protection is on, open **Settings → Deployment Protection → Protection Bypass for Automation**, create the secret and paste it into the Inngest integration settings. In production the serve origin is pinned to `VERCEL_PROJECT_PRODUCTION_URL` (set by Vercel; `lib/jobs/serve-options.ts`) and unauthenticated sync is disabled, so a PUT to `/api/inngest` must be signed.
5. **Anthropic.** In the Console create a PWS workspace with a monthly spend limit, create a key and store it as `ANTHROPIC_API_KEY` (Sensitive, Production).
6. **Remaining variables** from §3; mark every secret as Sensitive.
7. **Deploy**: push to the production branch (`main`) or redeploy. The build runs migrations first, then `next build`; a migration failure fails the build and nothing is promoted.
8. **Verify**: run the post-deploy smoke test (§9). The Inngest dashboard must show the app `parallel-world-simulator` with six functions: `extract-knowledge`, `build-world`, `start-run-group`, `run-simulation`, `generate-report`, `run-panel`.
9. **Protect**: add Vercel Firewall rate-limit rules (§12) and share the access code with the team out of band.

## 5. Preview deployments and the migrations policy
- **Previews use a separate staging Supabase project** (Preview-scoped `DATABASE_URL` and `DIRECT_URL`). Never point Preview at production: the build migrates whatever database it is given **(doc decision)**.
- **Staging is disposable.** If two open branches carry conflicting migrations, rebase the later branch, regenerate its migration with `pnpm db:generate`, and rebuild staging from `main` (drop the schema, then `pnpm db:migrate`).
- **Previews default to mock** (`AI_PROVIDER=mock`, no spend). For a live preview use a separate low-limit key.
- **Jobs in previews**: either Inngest branch environments through the integration (check that the integration syncs Preview deployments), or `JOB_DRIVER=inline` with `AI_PROVIDER=mock`; on Vercel the inline driver runs jobs inside `after()` within the calling route's `maxDuration`, and the env guard refuses inline with a live provider (ARCHITECTURE §9.4).
- **Access**: keep Vercel Authentication (Deployment Protection) on previews, in addition to the access code.
- **Migration rules (expand and contract)**:
  1. Generate with `pnpm db:generate`; review the SQL in the PR; never edit a migration after it is merged.
  2. A release may only add: new tables, new nullable columns or columns with defaults, new indexes, new enum values.
  3. Renames, drops and tighter constraints happen in a later release, once no deployed code uses the old shape.
  4. The previous deployment must keep working on the new schema, because it serves traffic during the build and is the rollback target.
  5. No down migrations; fix forward with a new migration.

## 6. Rollback
1. **App**: Vercel → Deployments → the previous production deployment → **Instant Rollback**. Nothing is rebuilt and no migration runs; expand-only migrations keep the old code working.
2. **Inngest**: open the app in the Inngest dashboard and **Resync**, because the functions registered by the newer deploy may not match the rolled-back code **(doc decision)**. Check `/api/health`.
3. **In-flight runs** continue on the rolled-back code. Step names are stable across adjacent releases, so memoized steps replay; any replica that fails can be resumed from the UI. During an incident you can pause a function in the Inngest dashboard and resume it afterwards.
4. **Bad migration**: write a forward migration that repairs it. Restore from Supabase backups (daily on Pro; point-in-time recovery is an add-on) only for data loss.
5. **Provider incident**: wait for recovery, then **Resume** failed replicas; switching to mock is not a fix for real users.

## 7. Monitoring
| What | Where | Look for |
|---|---|---|
| Jobs | Inngest dashboard: Runs, Functions | failures, retries, runs waiting on concurrency, step durations near the 300 s cap |
| Application logs | Vercel → Logs (JSON lines; filter on `level`, `route`, `runId`) | `504 FUNCTION_INVOCATION_TIMEOUT` on `/api/inngest`, 5xx, `EnvValidationError` |
| Function metrics | Vercel Observability | `/api/inngest` duration p95, memory, invocation counts |
| Health | an uptime monitor on `GET /api/health` every 5 minutes | 503 or degraded checks |
| Database | Supabase reports | connections against the pooler limit, database size, slow queries, paused project |
| LLM spend | Anthropic Console → Usage | daily spend against the limit, 429 rates |
| In the app | Settings page, run header cost, report audit panel, log drawer | cost against estimate, job events |

Read-only queries for `llm_calls` (columns per DATA_MODEL §4.21):
```sql
-- spend per day and role, last 14 days
select date_trunc('day', created_at) as day, role, round(sum(cost_usd)::numeric, 4) as usd, count(*) as calls
from llm_calls where created_at > now() - interval '14 days' group by 1, 2 order by 1 desc, 2;
-- call status and error codes per model, last 24 hours (rate limits and invalid outputs show up here)
select model, status, error_code, count(*) from llm_calls where created_at > now() - interval '1 day' group by 1, 2, 3 order by 1, 2, 3;
```

## 8. Cost controls

> The complete list of env-overridable tunables is ENGINE.md §20; this table shows the subset operators usually change.
| Control | Where | Recommended production setting |
|---|---|---|
| `MAX_REPLICA_COST_USD`: per-replica cap and ceiling of the run's `maxCostUsd` | env | $2.00 (ADR-0024) |
| `MAX_RUN_GROUP_COST_USD`: per-group cap and ceiling of `maxGroupCostUsd` | env | $10.00 (ADR-0024) |
| `maxCostUsd` and `maxGroupCostUsd` per run group | **New run** sheet | default to the env caps; users may lower them |
| Pre-flight estimate | run, report and panel creation | refuses a start whose estimate exceeds its cap (group cap for run groups, replica cap for reports and panels) |
| `MAX_CONCURRENT_RUNS` | env | 3 on Inngest Free (5 concurrent steps account-wide) |
| `MAX_QUEUED_RUNS` (28) | `lib/config/limits.ts` | caps queued plus running replicas (429 `LIMIT_EXCEEDED`) |
| `MAX_AGENTS`, `MAX_ROUNDS`, `MAX_REPLICAS` | env | 300 / 30 / 7, lower to shrink the blast radius |
| `AI_CONCURRENCY` | env | 12; lower when 429s appear |
| Workspace spend limit | Anthropic Console | the monthly budget |
| Spend management | Vercel → Billing | alert and hard limit |
| Execution quota | Inngest plan | Free pauses at 50k executions per month |
| Mock mode | `AI_PROVIDER=mock` | previews and demos |

Reference costs (DESIGN §0): a default run (80 agents × 16 rounds × 3 replicas) uses under $1 of agent-model spend, and analysis plus report add about $0.3–0.8. ENGINE §16.3 estimates about $0.3 of agent spend per default group, $0.13 of narratives per replica and $0.45 for the report; the maximum envelope is about $1.1 per replica. A default run group is about 230 Inngest steps, so Inngest Free covers roughly 200 default groups a month (NFR-22). The smoke test costs a few cents.

## 9. Smoke test after every production deploy
1. `GET https://<domain>/api/health` returns 200 with the database ok, jobs `inngest` ok and the provider `anthropic` configured.
2. Open the app, pass the access page, open **Settings**: provider `anthropic`, the expected models, drivers `postgres` and `inngest`, gate on, prompt logging off, no mock banner.
3. By hand (there is no scripted live smoke command yet): **Load examples** → example 1 → **New run** with 12 agents, 2 rounds, 1 replica → completed → report → one interview question.
4. The Inngest dashboard shows the runs completed without failed steps.
5. The run cost is under $0.10 and the run header equals the sum of its `llm_calls`.
6. Delete the smoke scenario. Record the date, commit and cost in the release notes (`CHANGELOG.md`).

## 10. Troubleshooting
| Symptom | Likely cause | Fix |
|---|---|---|
| `prepared statement "…" already exists` or `does not exist` | prepared statements on the transaction pooler | keep `prepare: false` (`lib/db/client.ts`); make sure `DATABASE_URL` is the 6543 pooler and nothing else creates a client |
| `pnpm db:migrate` fails in the build with `ENETUNREACH`, `ENOTFOUND` or a timeout | `DIRECT_URL` is the IPv6-only direct host | use the **session pooler** string (port 5432, `pooler.supabase.com` host) |
| `pnpm db:migrate` refuses to run | `DIRECT_URL` is missing or points at port 6543, or PGlite is selected on Vercel | set the session pooler string and `DATABASE_DRIVER=postgres` for that environment |
| `password authentication failed` | pooler user must be `postgres.<project-ref>`, or the password has unencoded characters | copy the string from **Connect**; URL-encode the password |
| `504 FUNCTION_INVOCATION_TIMEOUT` on `/api/inngest`, steps retried | a step ran past 300 s | read step durations in `job_events`; split the step or lower the step budget and with it the derived `maxRuntime` (150 s = 300 − 120 − 30, `lib/config/limits.ts`); confirm `maxDuration = 300` in the route |
| Replicas stay `queued` | the dispatcher is waiting for a free slot (`MAX_CONCURRENT_RUNS` replicas already running), or Inngest is not calling the app (not synced, Deployment Protection, missing keys) | look for other running groups; **Resync** in Inngest; configure the protection bypass; check the keys |
| Inngest reports signature errors (401) | signing key mismatch after a rotation | set `INNGEST_SIGNING_KEY_FALLBACK` during the rotation, update the key, redeploy |
| Many 429 warnings and slow rounds | provider rate limit | lower `AI_CONCURRENCY` and concurrent runs; check the Anthropic usage tier; runs continue with backoff |
| `413 FUNCTION_PAYLOAD_TOO_LARGE` on upload | request body above 4.5 MB | files are capped at 4 MB: split the document or paste the relevant text (Blob client uploads are on the roadmap) |
| "Server configuration is invalid" or `EnvValidationError` in logs | a missing or malformed variable | the log lists the variable names; set them for that environment and redeploy |
| Mock banner in production | no `AI_PROVIDER` and no provider key | set `AI_PROVIDER=anthropic` and `ANTHROPIC_API_KEY`; redeploy |
| "Max client connections reached" | pooler exhaustion | lower concurrency (`MAX_CONCURRENT_RUNS`, `AI_CONCURRENCY`); the app pool is a fixed 5 connections per instance (`POSTGRES_POOL_MAX` constant in `lib/db/client.ts`, not an env variable); raise the Supabase compute size |
| Database unreachable, Supabase shows the project paused | Free project inactive for a week | restore it in the dashboard; move to Pro |
| The access page keeps coming back | cookie not stored (a non-HTTPS host gets no Secure cookie) or the code was rotated | use HTTPS; sign in again after a rotation |
| Interview answer stops early | the 300 s route limit, a provider error (an `error` part in the stream) or a client disconnect | ask again; the failed agent turn is stored with an error marker; check the logs |

## 11. Local development runbook
### 11.1 Zero setup (no accounts)
```bash
pnpm install
pnpm dev              # http://localhost:3000 · PGlite in ./.data/pglite, migrated on first use · mock provider · inline driver
```
No `.env` file is needed (FR-MOCK-04); the masthead shows the mock banner. Reset the local database with `pnpm db:reset` after stopping `pnpm dev`. A PGlite directory created before the Phase 1 closeout (T1.7, 2026-10-19) needs that reset once: the pre-release migration `0001_domain_schema` was regenerated before the first release (last when T1.7 added the remaining foreign-key indexes), and an old directory cannot apply the new file (the first start fails with a "PGlite migration failed" error). PGlite allows one process per data directory: stop `pnpm dev` before `pnpm db:studio` or any script that opens the database, or point the second process at another `PGLITE_DIR`.

### 11.2 Full fidelity (real services)
Use a Supabase **development** project (never production) and put this in `.env.local`:
```bash
DATABASE_URL=postgresql://postgres.<ref>:<password>@aws-0-<region>.pooler.supabase.com:6543/postgres?sslmode=require
DIRECT_URL=postgresql://postgres.<ref>:<password>@aws-0-<region>.pooler.supabase.com:5432/postgres?sslmode=require
JOB_DRIVER=inngest
INNGEST_DEV=1
AI_PROVIDER=anthropic
ANTHROPIC_API_KEY=<your key>
MAX_REPLICA_COST_USD=0.50
```
Then `pnpm db:migrate`; in one terminal `pnpm inngest:dev` (`npx inngest-cli@latest dev`; UI at http://localhost:8288, pointed at http://localhost:3000/api/inngest); in another `pnpm dev`. Inspect runs and steps in the Dev Server UI and job events in the app's log drawer.

### 11.3 Mixed modes
| Goal | Database | Jobs | AI |
|---|---|---|---|
| UI work and demos | PGlite | inline | mock |
| Debug orchestration without spend | PGlite | Inngest Dev Server | mock |
| Prompt work on real models, small runs | PGlite | inline | anthropic with a low `MAX_REPLICA_COST_USD` |
| Pre-release rehearsal | Supabase dev project | Inngest Dev Server | anthropic |

### 11.4 Commands
`pnpm dev` · `build` · `start` · `lint` · `typecheck` · `test` · `test:integration` · `test:e2e` · `test:coverage` · `check` · `check:tokens` · `db:generate` · `db:migrate` · `db:reset` · `db:studio` · `inngest:dev` (definitions in TESTING §3; the scaffold already has `dev`, `build`, `start`, `lint`, `db:generate`, `db:studio`). On Windows, Git Bash and PowerShell both work; a PGlite lock error almost always means a second process holds `.data/pglite`.

## 12. Access control
Without `ACCESS_CODE`, anyone who can reach the URL can create scenarios and runs and spend the model budget; the server-side cost caps (per-replica and per-group limits, run-queue limits, report and panel estimates) still apply, but they bound each action, not the number of people taking it. For the team deployment:
- Enable Vercel Deployment Protection (SSO or password) on production and previews, and/or
- set `ACCESS_CODE` to at least 12 random characters shared out of band (the gate is in `proxy.ts`; rotating the code signs everyone out).
Using both is the safest setting. Only `/api/health` and `/api/inngest` (signed requests only; unauthenticated sync is disabled) bypass the gate, matched exactly.

## 13. Security posture summary
- **Access**: an internal tool without accounts (owner decision D2). Every deployed URL should set `ACCESS_CODE` (signed, HttpOnly, SameSite=Lax cookie; rotating the code signs everyone out); previews also keep Vercel Deployment Protection.
- **Job endpoint**: `/api/inngest` accepts only requests signed with the Inngest signing key, is excluded from the access gate and reaches the app through the protection bypass.
- **Secrets**: only in Vercel environment variables (Sensitive), never in code, logs, job events or client bundles; `.env*` is gitignored and `.env.example` holds placeholders.
- **Inputs and outputs**: Zod validation on every route and action; SSRF guard for URL seeds; size, MIME and magic-byte checks for uploads; raw files are not stored; seed text is delimited as untrusted data in prompts; every model output is schema-validated and report quotes are checked against stored posts.
- **Transport and headers**: HTTPS with HSTS, a per-request nonce CSP, `nosniff`, a strict referrer policy, `frame-ancestors 'none'`, no CORS.
- **Data**: everything lives in the team's Supabase project in the chosen region; seed text leaves only to the configured LLM provider; prompt logging is off; deleting a scenario cascades to its derived data; the Supabase Data API is not exposed.
- **Spend**: per-replica and per-group cost caps, pre-flight estimates, the dispatcher and concurrency limits, plus provider, Vercel and Inngest limits.
- **Abuse**: Vercel Firewall rate-limit rules, for example 10 requests per minute per IP on `/api/access` and 60 per minute on mutating `/api/*` routes, tuned for a team behind one office IP **(doc decision)**.
- **Reviews**: a security-review pass on ingest, API, access gate and headers before each release; `/security-scan` whenever harness settings, hooks, agents, skills or secret handling change.

Doc decisions in this file: region pairing (§1); Preview mock default and staging project (§3, §5); `engines.node` `>=22.12.0 <25` (§4); `db:migrate` guards (§4); Supabase Data API and RLS stance (§4); Inngest resync after rollback (§6); Firewall rate-limit values (§12).
