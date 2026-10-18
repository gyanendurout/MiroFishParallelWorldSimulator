# ADR-0013: Editorial research-lab UI direction

## Status
Accepted, 2026-10-18

## Context
Users read long reports and decide from them. The UI must be original (ADR-0014), must not look like a stock template, and must keep simulated content visibly separate from analysis. The owner gave the designers free rein.

## Decision
Adopt the "editorial research lab" direction: warm paper and ink in the light theme, a display serif for headings, a humanist sans for interface text and a monospace for data; dark "observatory" glass surfaces for views into the simulated world (knowledge graph, live Feed and Forum, run monitor); and a "night edition" dark theme. `UI_DESIGN_SYSTEM.md` owns tokens, components, page specs, data-visualisation and copy rules.

## Alternatives considered
| Option | Why not chosen |
|---|---|
| Dark mission-control dashboard | hard to read long text; generic look |
| Swiss / International minimalism | readable but less distinctive, with a weaker separation of real and simulated material |

## Consequences
- Long reports are comfortable to read, and simulated material is unmistakable.
- shadcn primitives need re-theming, and both materials must work in both themes.
- Visual changes start in `UI_DESIGN_SYSTEM.md`.

## Links
- DESIGN §8, §14 #13
- `UI_DESIGN_SYSTEM.md`
- REQUIREMENTS C7, NFR-18
