# ADR-0007: Attributes-first persona sampling

## Status
Accepted, 2026-10-18

## Context
Personas invented entirely by a language model are homogeneous and under-dispersed: digital twins were less dispersed than humans in 154 of 164 outcomes (R4). PWS also needs seeded reproducibility, and its activation, influence and opinion math read numeric persona fields. The reference project let the model write personas freely, and its stance fields never reached agents (R1).

## Decision
A deterministic, seeded sampler assigns every numeric and categorical attribute from the population spec: segment by share, age, region, income band, platform mix, activity tier (lurker 50% · occasional 30% · regular 15% · heavy 5%), influence tier (nano 85% · micro 12% · macro 3%), OCEAN traits, price sensitivity, stubbornness λ in [0.1, 0.9], prior brand affinities, experience level and baseline stance. The agent model then writes only narrative fields (name, handle, bio, voice, interests, "what would change my mind", stance text) for 10 agents per call and cannot change any number. The persona prefix is rendered once and stored.

## Alternatives considered
| Option | Why not chosen |
|---|---|
| The model invents complete personas | homogeneous, not reproducible, unreliable numeric fields |
| Census-style iterative proportional fitting | no suitable marginals for this niche; segment shares come from the spec, the built-in library or the user |

## Consequences
- Diversity by construction, and identical attributes for identical seeds.
- Persona generation is cheap (N/10 calls).
- Segment shares are assumptions (researcher-chosen in the example library) and must be stated in Methodology.
- Narrative text can clash with sampled numbers; the validator keeps the numbers and logs the clash.

## Links
- DESIGN §4.2, §4.3, §14 #7
- REQUIREMENTS FR-WLD-05…08; R4 §4
