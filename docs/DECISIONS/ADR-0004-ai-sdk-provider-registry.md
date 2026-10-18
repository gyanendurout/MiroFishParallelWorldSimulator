# ADR-0004: AI SDK provider registry, Claude models by default, deterministic mock

## Status
Accepted, 2026-10-18

## Context
PWS calls models in two roles: the agent role (persona narratives, agent turns, interviews; high volume, cheap) and the analyst/writer role (extraction, population spec, narratives, panel mapping, report sections; low volume, stronger). It needs schema-validated structured output, per-call token and cost accounting, prompt caching of persona prefixes, model switching by environment variable, and tests and demos that spend nothing (decision D4).

## Decision
Use the Vercel AI SDK (`ai` 7.x) with a provider registry in `lib/ai/provider.ts`; Claude models via the AI SDK are the default. Roles map to model ids in `lib/config/models.ts` (agent role: fast tier, temperature 0.9; analyst/writer role: stronger tier, temperature 0.4), overridable by environment. Structured calls use `generateText({ output: Output.object({ schema }) })`, always set `maxOutputTokens`, and retry with 429-aware backoff. Persona prefixes of at least 512 tokens are prompt-cached. `AI_PROVIDER=mock` swaps in a deterministic, schema-driven provider built on the SDK's test models. Every call reports usage to an injected callback that writes `llm_calls`; `lib/ai` has no other database access.

## Alternatives considered
| Option | Why not chosen |
|---|---|
| A provider's own SDK used directly | no provider swap; structured output and mocking would be hand-rolled |
| Agent frameworks with their own abstractions | heavier, opaque loops; PWS needs plain calls with strict schemas |
| Recorded fixtures instead of a mock provider | brittle when prompts change (ADR-0012) |

## Consequences
- Models and providers change by configuration, and cost accounting is uniform across roles.
- Tests and demo mode are deterministic and free (REQUIREMENTS FR-MOCK-01…03).
- AI SDK 7 changes (renamed structured-output API, a very large default output limit) must be respected; the version is pinned (ADR-0019).
- Provider-specific features such as caching and batch processing need adapter work behind the registry.

## Links
- DESIGN §0 (D4), §2.4, §4.7, §14 #4
- ADR-0012, ADR-0019
- REQUIREMENTS FR-COST-01, FR-COST-07, FR-COST-08, FR-MOCK-01, C8
