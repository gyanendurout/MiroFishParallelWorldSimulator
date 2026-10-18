// lib/utils/clock.ts — the only place the engine's wall clock comes from (ENGINE §1.3 rule 1)
export type Clock = { now(): Date };
export const systemClock: Clock = { now: () => new Date() };
export function fixedClock(iso: string): Clock {
  const at = Date.parse(iso);
  return { now: () => new Date(at) };
}
