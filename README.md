# Parallel World Simulator

Parallel World Simulator (PWS) turns a question and a few seed documents into a simulated world. It extracts the people, organizations and facts in the seeds, builds a population of agents with distinct attributes and a social graph, runs that population forward over simulated days on a feed and a forum, and writes a cited decision report, with agent interviews and variant comparisons alongside. It is a single Next.js app built for Vercel, with Supabase Postgres and Inngest in production, and it runs locally with no accounts at all.

## Quick start

Requirements: Node.js 22.x (22.12 or newer) or 24.x (recommended) and pnpm 9.

```bash
pnpm install && pnpm dev
```

Open http://localhost:3000. With no configuration the app uses an embedded PGlite database in `./.data/pglite`, the inline job driver and the mock AI provider; http://localhost:3000/api/health shows which drivers are active. To use a real provider or database, copy `.env.example` to `.env.local` and set the variables you need (every variable is documented there and validated in `lib/config/env.ts`).

If `./.data/pglite` was created before the Phase 1 closeout (T1.7, 2026-10-19), run `pnpm db:reset` once with `pnpm dev` stopped: the pre-release domain migration was regenerated, and an old directory cannot apply the new one.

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
| `pnpm check:tokens`                 | Design-token audit of `app/globals.css` (placeholder until T4.1)                                                                                         |
| `pnpm db:generate`                  | Generate a SQL migration from `lib/db/schema` into `lib/db/migrations`                                                                                   |
| `pnpm db:migrate`                   | Apply migrations to Postgres over `DIRECT_URL` (no-op with PGlite, which migrates on first use)                                                          |
| `pnpm db:reset`                     | Delete the local PGlite directory (`PGLITE_DIR`, only inside `.data/`); refuses Postgres; stop `pnpm dev` first                                          |
| `pnpm db:studio`                    | Drizzle Studio (Postgres when a URL is set, otherwise the local PGlite directory; stop `pnpm dev` first)                                                 |
| `pnpm inngest:dev`                  | Inngest Dev Server (UI on http://localhost:8288)                                                                                                         |
| `pnpm check`                        | lint, typecheck, test and build in sequence                                                                                                              |

## Documentation

Start with `docs/design/DESIGN.md`, the source of truth for scope, architecture and decisions.

- [Design](docs/design/DESIGN.md): product definition, architecture, orchestration, engine, testing, deployment
- [Requirements](docs/REQUIREMENTS.md)
- [Architecture](docs/ARCHITECTURE.md)
- [Data model](docs/DATA_MODEL.md)
- [UI design system](docs/UI_DESIGN_SYSTEM.md)
- [Folder structure](docs/FOLDER_STRUCTURE.md)
- [Conventions](docs/CONVENTIONS.md)
- [Glossary](docs/GLOSSARY.md)
- [Roadmap](docs/ROADMAP.md)
- [Decision records](docs/DECISIONS/README.md)
- [Master plan](docs/plans/2026-10-18-pws-master-plan.md)

## Stack

Next.js 16 (App Router, no `src/`), React 19, TypeScript 5, Tailwind CSS 4 with shadcn/ui (Base UI primitives), Vercel AI SDK 7 (Anthropic by default, plus OpenAI and OpenRouter), Drizzle ORM 0.45 on postgres.js or PGlite 0.5, Inngest 4, Zod 4, Vitest 5 and Playwright 1.64.
