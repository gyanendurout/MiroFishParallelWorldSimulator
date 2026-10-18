# ADR-0025: Worlds are versioned; rebuilding after runs creates a copy

- Status: Accepted, 2026-10-18
- Links: DESIGN.md s6, DATA_MODEL.md (worlds), REQUIREMENTS.md (World & population)

## Context
Users may edit segments and rebuild a world after run groups already exist. Mutating the
world in place would silently change what earlier runs and reports refer to.

## Decision
`worlds.version` increments per rebuild of the same scenario; a rebuild after any run group
exists creates a new world row (copy of spec + newly sampled agents) and leaves earlier worlds
untouched. Run groups reference the exact world id. Variants of a scenario share the base seed
by default (paired seeds) and may override it.

## Alternatives considered
- Mutate in place and warn (rejected: breaks reproducibility and comparisons).
- Forbid rebuilds once runs exist (rejected: too rigid for iterative work).

## Consequences
Reports and comparisons stay reproducible; storage grows per rebuild (acceptable at team scale);
the World tab shows a version switcher.
