# ADR-0019: Pin stable stack versions

## Status
Accepted, 2026-10-18

## Context
Versions verified by execution on 2026-10-18 (R3) showed churn risks: Drizzle 1.0 release candidates change the migration layout; TypeScript 7 breaks typescript-eslint; `create-next-app` for Next.js 16 enables Cache Components, which conflicts with a fully dynamic app; AI SDK 7 renamed its structured-output API and requests a very large output limit unless one is set. Agents building from specs need a stable target.

## Decision
Pin drizzle-orm 0.45.x and drizzle-kit 0.31.x, `typescript ^5`, and Next.js 16.4.x with `cacheComponents: false`; use no `src/` directory. The remaining versions follow DESIGN §2.4: React 19.3, Tailwind CSS 4.3, shadcn 4.22, `ai` 7.x, Inngest SDK 4.24, Zod 4, Recharts 3, PGlite 0.5, Vitest 5, Playwright 1.64, Node 22 or later.

## Alternatives considered
| Option | Why not chosen |
|---|---|
| Latest of everything (Drizzle 1.0 RC, TypeScript 7, Cache Components) | breaking changes during the build; tooling incompatibilities |

## Consequences
- Stable builds while agents implement the MVP.
- Upgrade debt accumulates and needs a planned dependency upgrade after the MVP.
- Docs state versions, and agents read R3 before using fast-moving APIs.

## Links
- DESIGN §2.4, §2.5, §14 #19
- REQUIREMENTS C4
