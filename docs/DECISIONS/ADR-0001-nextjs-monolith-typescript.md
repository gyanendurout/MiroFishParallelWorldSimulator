# ADR-0001: Next.js App Router monolith in strict TypeScript

## Status
Accepted, 2026-10-18

## Context
PWS is an internal app for a handful of non-engineers, deployed on Vercel (owner constraint) and built and maintained by agent subagents working from Markdown specs. It needs a UI, JSON APIs, file uploads, streamed chat and long background jobs (minutes and about 1,500 model calls for a default run group). A sibling team project already uses Next.js with Supabase. Vercel caps each function invocation (300 s by default, 800 s maximum on Pro). DESIGN §2.1 compared three approaches: (A) a Next.js monolith with a TypeScript engine and a job driver, (B) a Python engine (FastAPI + OASIS/CAMEL) with a Next.js UI, (C) Next.js with the Vercel Workflow DevKit.

## Decision
Build one Next.js App Router application (Next.js 16.4.x, React 19.3) in TypeScript strict mode: routes and pages in `app/`, feature modules in `features/`, shared UI in `components/`, and all domain logic in `lib/`, reached from routes only through the `lib/engine/index.ts` facade. Background work runs through a job driver (ADR-0002). The layering rules of DESIGN §2.3 are enforced by lint and review.

## Alternatives considered
| Option | Why not chosen |
|---|---|
| B: Python engine (FastAPI + OASIS/CAMEL) + Next.js UI | two deployments (Vercel plus a container host), two languages and test stacks, framework-dictated agent loops with higher per-agent cost, a team unfamiliar with the Python stack |
| C: Next.js + Vercel Workflow DevKit | same shape as A with a newer job API that lacks a concurrency primitive; kept as a swap option (ADR-0015) |
| SvelteKit | the team and harness agents know Next.js; shadcn/ui and the Vercel integrations are first-class for Next.js |

## Consequences
- One runtime, one deployment and one test stack (Vitest, Playwright); harness agents work in a single codebase.
- PWS owns its simulation engine (ADR-0005) and must split long work into short durable steps (ADR-0010).
- Seed parsing uses Node libraries (unpdf, mammoth, Readability + linkedom) instead of the Python ecosystem.
- Next.js majors move fast, so versions are pinned (ADR-0019).

## Links
- DESIGN §2.1, §2.3, §2.5, §14 #1
- ADR-0002, ADR-0005, ADR-0010, ADR-0019
- REQUIREMENTS C1, C4, NFR-20
