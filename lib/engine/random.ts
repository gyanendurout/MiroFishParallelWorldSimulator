// lib/engine/random.ts — the engine's randomness is lib/utils/rng.ts (PD-21): one generator for the engine and the mock
export { createRng, cyrb128, streamKey, xoshiro128ss, type Rng } from "@/lib/utils/rng";
