# ADR-0003: Supabase Postgres with Drizzle; knowledge graph stored relationally

## Status
Accepted, 2026-10-18

## Context
PWS stores scenarios, seed text, knowledge graphs of up to about 2,000 entities, worlds of up to 300 agents, posts, exposures, per-round metrics, reports, interviews, call records and job events. Seed documents are confidential and must stay in the team's database. The team already uses Supabase. The reference project depended on a hosted graph-memory service whose metered credits and type limits constrained it (R1).

## Decision
Use Supabase Postgres through postgres.js and Drizzle ORM (drizzle-orm 0.45.x, drizzle-kit 0.31.x). Production connects through the transaction pooler (port 6543, `prepare: false`); migrations run against `DIRECT_URL`. The knowledge graph is three relational tables (`entities`, `relations`, `facts`) with no graph database or memory service. Conventions: UUID v7 ids, `timestamptz` audit columns, JSONB sub-documents validated by Zod at the boundary, Postgres enums, cascading deletes from the scenario downward, and a stored seed and model id on every generative artifact.

## Alternatives considered
| Option | Why not chosen |
|---|---|
| Neon Postgres | equivalent database; the team knows Supabase, which also offers Realtime and Auth for the roadmap |
| Graph database or hosted graph memory (Neo4j, Zep) | an extra service and vendor, metered credits and type limits, seed text processed by a third party; unnecessary at ≤ 2k nodes |
| Separate vector store | the MVP uses no embeddings |

## Consequences
- One data service; seed data leaves the team's database only for the model provider (REQUIREMENTS NFR-15).
- Graph queries are SQL, which is adequate at this size; revisit beyond 2k nodes.
- Pooler rules apply: no prepared statements, short transactions, migrations on the direct URL.
- The same schema must also run on PGlite (ADR-0021).

## Links
- DESIGN §2.4, §4.1, §6, §11, §14 #3
- ADR-0019, ADR-0021
- REQUIREMENTS FR-KG-01…07, FR-SCN-08, NFR-15
