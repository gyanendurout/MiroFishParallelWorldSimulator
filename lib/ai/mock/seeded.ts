import type { LlmPurpose } from "@/lib/engine/schemas/enums";
import { createRng, streamKey, type Rng } from "@/lib/utils/rng";

/**
 * Mock stream keys (ENGINE.md section 1.2): `pws:<seed>:mock:<purpose>:<round>:<index>`, where seed
 * is the run, world or base seed of the caller. Ids never enter keys, so reruns are byte-identical.
 */
export function mockSeedKey(
  seed: number,
  purpose: LlmPurpose,
  round: number,
  index: number,
): string {
  return streamKey(seed, "mock", purpose, round, index);
}

export function mockRng(key: string): Rng {
  return createRng(key);
}
