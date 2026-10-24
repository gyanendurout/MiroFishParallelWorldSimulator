---
name: deploy-vercel
description: Use when preparing or performing a Parallel World Simulator deployment to Vercel with Supabase and Inngest, or a rollback. Walks the DEPLOYMENT.md runbook as a checklist. Never deploys without explicit owner confirmation in the current conversation.
disable-model-invocation: true
---

# deploy-vercel

Source of truth: `docs/DEPLOYMENT.md`. This skill is a checklist. **Do not deploy, push, tag, change Vercel/Supabase/Inngest settings, or run `vercel` commands until the owner explicitly confirms the target (production or preview) in this conversation.** Never print or write secret values; refer to variable names only.

## 1. Pre-flight (read-only)

```bash
git status --short && git log --oneline -5
pnpm install --frozen-lockfile
pnpm lint && pnpm typecheck && pnpm test:coverage && pnpm build
pnpm test:e2e
```

All must pass (use the `verify` skill). Check `vercel.json` (`pnpm db:migrate && pnpm build`), `package.json` engines (`>=22.12.0 <25`), and that new migrations are expand-only (DEPLOYMENT section 5).

## 2. Owner prerequisites (ask, do not assume)

Vercel Pro team and project imported from GitHub; Supabase Pro project (two connection strings: transaction pooler 6543 as `DATABASE_URL`, session pooler 5432 as `DIRECT_URL`, both with `?sslmode=require`); Inngest installed via the Vercel Marketplace; Anthropic workspace with a monthly spend limit; ADR-0024 caps confirmed; an `ACCESS_CODE` of 12 or more random characters shared out of band.

## 3. Environment (DEPLOYMENT section 3; mark secrets Sensitive)

| Variable                                                                                       | Production             | Preview                         |
| ---------------------------------------------------------------------------------------------- | ---------------------- | ------------------------------- |
| `DATABASE_URL`, `DIRECT_URL`                                                                   | prod project poolers   | separate staging project        |
| `JOB_DRIVER`                                                                                   | `inngest`              | `inngest` or `inline` with mock |
| `INNGEST_EVENT_KEY`, `INNGEST_SIGNING_KEY`                                                     | set by integration     | set by integration              |
| `AI_PROVIDER`                                                                                  | `anthropic` (explicit) | `mock`                          |
| `ANTHROPIC_API_KEY`                                                                            | production key         | none, or a low-limit key        |
| `MAX_REPLICA_COST_USD` / `MAX_RUN_GROUP_COST_USD` / `MAX_CONCURRENT_RUNS`                      | 2.00 / 10.00 / 3       | 0.50 / 2.00 / 1                 |
| `ACCESS_CODE`                                                                                  | set                    | set                             |
| `LOG_PROMPTS`                                                                                  | `false`                | `false`                         |
| Env changes take effect only after a redeploy. Preview must never use the production database. |

## 4. Deploy (after confirmation)

Production deploys when the production branch (`main`) is pushed or redeployed from the Vercel dashboard; the push is the owner's action unless they ask you to run it. The build applies migrations first; a migration failure fails the build and promotes nothing. Verify Inngest shows app `parallel-world-simulator` with six functions (`extract-knowledge`, `build-world`, `start-run-group`, `run-simulation`, `generate-report`, `run-panel`).

## 5. Smoke test (DEPLOYMENT section 9)

1. `GET /api/health` returns 200: database ok, jobs inngest ok, provider anthropic configured.
2. Pass the access page; Settings shows provider anthropic, expected models, gate on, prompt logging off, no mock banner.
3. `pnpm smoke:live -- --target https://<domain>` with `SMOKE_ACCESS_CODE` set (when the script exists), or by hand: Load examples, example 1, New run (12 agents, 2 rounds, 1 replica), report, one interview question.
4. Inngest dashboard: runs completed, no failed steps. Cost under $0.10 and header equals the sum of `llm_calls`.
5. Delete the smoke scenario; record date, commit and cost in `CHANGELOG.md`.

## 6. Rollback (DEPLOYMENT section 6)

Vercel, Deployments, previous production deployment, Instant Rollback; then Resync the app in the Inngest dashboard and check `/api/health`. Bad migration: fix forward with a new migration; restore backups only for data loss.
