# Parallel World Simulator

Parallel World Simulator (PWS) turns a question and a few seed documents into a simulated world. It extracts the people, organizations and facts in the seeds, builds a population of agents with distinct attributes and a social graph, runs that population forward over simulated days on a feed and a forum, and writes a cited decision report, with agent interviews and variant comparisons alongside. It is a single Next.js app built for Vercel, with Supabase Postgres and Inngest in production, and it runs locally with no accounts at all.

## What you can do

- Ask a question and add seed material (paste, upload PDF/DOCX/HTML/Markdown/text, or URL); PWS extracts entities, relations and facts.
- Build a population of persona agents with a follow graph, then run a multi-round simulation on a Feed and a Forum with scheduled events and replicas.
- Read a cited decision report with a verdict, evidence grade, predictions, risks and charts; export it as Markdown or CSV.
- Interview single agents, run panels (Van Westendorp PSM, Gabor-Granger, MaxDiff-lite) and compare variants.
- Control spend with pre-flight estimates and per-replica and per-group cost caps; protect a deployment with an optional access code.

## Quick start

Requirements: Node.js 22.x (22.12 or newer) or 24.x (recommended) and pnpm 9.

```bash
pnpm install && pnpm dev
```

Open http://localhost:3000 and use "Try an example" on the dashboard. With no configuration the app uses an embedded PGlite database in `./.data/pglite`, the inline job driver and the mock AI provider; http://localhost:3000/api/health shows which drivers are active. To use a real provider or database, copy `.env.example` to `.env.local` and set the variables you need (every variable is documented there and validated in `lib/config/env.ts`).

If an old `./.data/pglite` directory fails to migrate, run `pnpm db:reset` with `pnpm dev` stopped.

To run jobs through Inngest locally, start the Dev Server with `pnpm inngest:dev` and the app with `pnpm dev:inngest` in a second terminal.

## Scripts

| Script                              | What it does                                                                                                                                             |
| ----------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `pnpm dev`                          | Next.js dev server (Turbopack) on port 3000                                                                                                              |
| `pnpm dev:inngest`                  | Dev server with `JOB_DRIVER=inngest` and `INNGEST_DEV=1` (pair with `pnpm inngest:dev`)                                                                  |
| `pnpm build` / `pnpm start`         | Production build / serve the build                                                                                                                       |
| `pnpm lint`                         | ESLint 9 flat config, including the layering import rules                                                                                                |
| `pnpm typecheck`                    | Generate Next.js route types, then `tsc --noEmit`                                                                                                        |
| `pnpm format` / `pnpm format:check` | Prettier (with the Tailwind class sorter): write / check                                                                                                 |
| `pnpm test`                         | Vitest: colocated unit tests (`lib/**/*.test.ts`) and integration tests (`tests/integration`)                                                            |
| `pnpm test:unit`                    | Unit tests only (`lib/**/*.test.ts`)                                                                                                                     |
| `pnpm test:watch`                   | Vitest in watch mode                                                                                                                                     |
| `pnpm test:coverage`                | Vitest with V8 coverage on `lib/**`                                                                                                                      |
| `pnpm test:integration`             | Integration tests only (PGlite with the committed migrations)                                                                                            |
| `pnpm test:e2e`                     | Playwright (Chromium) on port 3100 in mock mode: `next dev` locally, `next start` in CI after a build; first run `pnpm exec playwright install chromium` |
| `pnpm test:e2e:ui`                  | Playwright UI mode                                                                                                                                       |
| `pnpm test:e2e:all`                 | Every Playwright project                                                                                                                                 |
| `pnpm test:e2e:update`              | Chromium e2e run that updates visual snapshots                                                                                                           |
| `pnpm check:tokens`                 | Design-token audit of `app/globals.css`                                                                                       |
| `pnpm db:generate`                  | Generate a SQL migration from `lib/db/schema` into `lib/db/migrations`                                                                                   |
| `pnpm db:migrate`                   | Apply migrations to Postgres over `DIRECT_URL` (no-op with PGlite, which migrates on first use)                                                          |
| `pnpm db:reset`                     | Delete the local PGlite directory (`PGLITE_DIR`, only inside `.data/`); refuses Postgres; stop `pnpm dev` first                                          |
| `pnpm db:studio`                    | Drizzle Studio (Postgres when a URL is set, otherwise the local PGlite directory; stop `pnpm dev` first)                                                 |
| `pnpm inngest:dev`                  | Inngest Dev Server (UI on http://localhost:8288)                                                                                                         |
| `pnpm check`                        | lint, typecheck, tests with the 80% coverage gate on `lib/**`, and build in sequence                                                                      |

## Documentation

Start with `docs/design/DESIGN.md`, the source of truth for scope, architecture and decisions. Owners and operators: [Handoff](docs/HANDOFF.md) and [Deployment](docs/DEPLOYMENT.md).

- [Design](docs/design/DESIGN.md): product definition, architecture, orchestration, engine, testing, deployment
- [Requirements](docs/REQUIREMENTS.md)
- [Architecture](docs/ARCHITECTURE.md)
- [API](docs/API.md)
- [Engine](docs/ENGINE.md)
- [Data model](docs/DATA_MODEL.md)
- [UI design system](docs/UI_DESIGN_SYSTEM.md)
- [Folder structure](docs/FOLDER_STRUCTURE.md)
- [Conventions](docs/CONVENTIONS.md)
- [Testing](docs/TESTING.md)
- [Claude Code harness](docs/HARNESS.md) (`/enhance <requirement>`)
- [Codemaps](docs/CODEMAPS/README.md)
- [Changelog](CHANGELOG.md)
- [Glossary](docs/GLOSSARY.md)
- [Roadmap](docs/ROADMAP.md)
- [Decision records](docs/DECISIONS/README.md)
- [Master plan](docs/plans/2026-10-18-pws-master-plan.md)

## Stack

Next.js 16 (App Router, no `src/`), React 19, TypeScript 5, Tailwind CSS 4 with shadcn/ui (Base UI primitives), Vercel AI SDK 7 (Anthropic by default, plus OpenAI and OpenRouter), Drizzle ORM 0.45 on postgres.js or PGlite 0.5, Inngest 4, Zod 4, Vitest 5 and Playwright 1.64.
