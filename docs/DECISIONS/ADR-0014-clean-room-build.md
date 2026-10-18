# ADR-0014: Clean-room build — nothing reused from MiroFish (AGPL-3.0)

## Status
Accepted, 2026-10-18

## Context
- The reference project studied for capability parity is **MiroFish** (github.com/666ghj/MiroFish), a Python (Flask) and Vue application licensed under the **GNU Affero General Public License v3.0 (AGPL-3.0)**, unmodified and without additional terms (R1).
- AGPL-3.0 §13 (Remote Network Interaction) requires anyone who modifies the program and lets users interact with it over a network to offer those users the Corresponding Source of the modified version. PWS is a hosted web application, so any derivative of MiroFish would carry that obligation.
- The owner mandated an original product: original UI, no MiroFish name, logo or references, and no use of its interface (DESIGN §0; findings.md, user requirement 4).

## Decision
1. PWS reuses **no code, prompts, assets, copy, UI or data** from MiroFish: no fork, no port, no vendored files, no package dependency, no demo datasets.
2. MiroFish's capabilities were studied only from publicly available material — its public documentation and README, the maintainer FAQ and issue tracker, the public demo page and the public repository — and recorded as paraphrased capability notes (R1 `research_notes/Parallel world simulator build research/mirofish_product_and_architecture.md`, R2 `…/mirofish_console_and_report_anatomy.md`) that reproduce no code, prompt or UI text beyond identifier names.
3. PWS is specified and built only from its own documents (DESIGN.md and the derived specs); implementers do not consult MiroFish's source.
4. The product contains no MiroFish name, logo or reference — not in the UI, code, package metadata, copy, or `docs/` (this ADR is the only exception); documents call it "the reference project". The application, package and deployment are named Parallel World Simulator / `parallel-world-simulator`.

## Alternatives considered
| Option | Why not chosen |
|---|---|
| Fork MiroFish | AGPL §13 source-offer obligations for the hosted app; Python/Vue stack mismatch; inherits unwired controls, no checkpoints and no seeds; violates the owner's mandate |
| Port its code to TypeScript | a translation is still a derivative work, so the AGPL still applies |
| Run it as a service behind PWS | network use of a modified version still triggers §13, and it brings its hosted graph-memory dependency |

## Consequences
- PWS is not a "modified version" of an AGPL-3.0 program, so AGPL §13 obligations do not attach and the owner stays free to choose PWS's licence (engineering assessment, not legal advice).
- The owner's mandate of no references in the product is satisfied.
- Every capability is designed from scratch, which is also where PWS improves on the reference project (REQUIREMENTS §6).
- Ongoing hygiene: reviewers reject changes that copy text, prompts or assets from MiroFish; a name-guard check should fail CI when the name appears in `app/`, `components/`, `features/`, `lib/`, `public/`, `tests/` or `docs/` (this file excepted); the research notes stay outside `docs/` and outside the build output.

## Links
- DESIGN §0, §14 #14
- GNU AGPL v3.0, §13: https://www.gnu.org/licenses/agpl-3.0.html
- REQUIREMENTS C5, §6; findings.md (R1, R2)
