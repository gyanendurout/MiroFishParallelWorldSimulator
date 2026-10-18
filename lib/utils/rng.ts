/**
 * Seeded randomness (ENGINE.md section 1): xoshiro128** streams seeded by the cyrb128 hash of a
 * string key such as `pws:42:agent:0`. Shared by the mock provider (lib/ai/mock) and the engine
 * (lib/engine/random.ts re-exports it in Phase 2). Pure 32-bit integer maths: exact in JavaScript.
 */
import { InternalError } from "./errors";

export type Uint128 = readonly [number, number, number, number];

export function cyrb128(text: string): Uint128 {
  let h1 = 1779033703;
  let h2 = 3144134277;
  let h3 = 1013904242;
  let h4 = 2773480762;
  for (let i = 0; i < text.length; i += 1) {
    const k = text.charCodeAt(i);
    h1 = h2 ^ Math.imul(h1 ^ k, 597399067);
    h2 = h3 ^ Math.imul(h2 ^ k, 2869860233);
    h3 = h4 ^ Math.imul(h3 ^ k, 951274213);
    h4 = h1 ^ Math.imul(h4 ^ k, 2716044179);
  }
  h1 = Math.imul(h3 ^ (h1 >>> 18), 597399067);
  h2 = Math.imul(h4 ^ (h2 >>> 22), 2869860233);
  h3 = Math.imul(h1 ^ (h3 >>> 17), 951274213);
  h4 = Math.imul(h2 ^ (h4 >>> 19), 2716044179);
  h1 ^= h2 ^ h3 ^ h4;
  h2 ^= h1;
  h3 ^= h1;
  h4 ^= h1;
  const state = [h1 >>> 0, h2 >>> 0, h3 >>> 0, h4 >>> 0] as const;
  return state.every((v) => v === 0) ? [1, 0, 0, 0] : state;
}

const rotl = (x: number, k: number): number => (x << k) | (x >>> (32 - k));

/** xoshiro128**: returns a generator of uint32 values. */
export function xoshiro128ss(seed: Uint128): () => number {
  let [a, b, c, d] = seed;
  return () => {
    const result = Math.imul(rotl(Math.imul(b, 5), 7), 9);
    const t = b << 9;
    c ^= a;
    d ^= b;
    b ^= c;
    a ^= d;
    c ^= t;
    d = rotl(d, 11);
    return result >>> 0;
  };
}

export interface Rng {
  /** Float in [0, 1). */
  next(): number;
  /** Integer in [lo, hi], inclusive. */
  int(lo: number, hi: number): number;
  bernoulli(p: number): boolean;
  /** Box-Muller with two draws and no cached second value. */
  normal(mean: number, sd: number): number;
  /** Throws InternalError on an empty list. */
  pick<T>(items: readonly T[]): T;
  /**
   * First index whose cumulative weight exceeds next() * total; negative weights count as 0.
   * Throws InternalError when no weight is positive.
   */
  weighted(weights: readonly number[]): number;
  /** Fisher-Yates from the last index down; returns a copy. */
  shuffle<T>(items: readonly T[]): T[];
  /** Efraimidis-Spirakis: k items, key u^(1/w); weight 0 is never chosen. */
  sampleWeighted<T>(items: readonly T[], weights: readonly number[], k: number): T[];
}

/** Stream for one key; the same key always yields the same sequence. */
export function createRng(key: string): Rng {
  const nextU32 = xoshiro128ss(cyrb128(key));
  const next = (): number => nextU32() / 2 ** 32;
  const int = (lo: number, hi: number): number => lo + Math.floor(next() * (hi - lo + 1));
  return {
    next,
    int,
    bernoulli: (p) => next() < p,
    normal: (mean, sd) => {
      const u1 = next();
      const u2 = next();
      return mean + sd * Math.sqrt(-2 * Math.log(1 - u1)) * Math.cos(2 * Math.PI * u2);
    },
    pick: <T>(items: readonly T[]): T => {
      if (items.length === 0) throw new InternalError("pick() needs at least one item");
      return items[int(0, items.length - 1)] as T;
    },
    weighted: (weights) => {
      const total = weights.reduce((sum, w) => sum + Math.max(0, w), 0);
      if (!(total > 0)) throw new InternalError("weighted() needs at least one positive weight");
      const target = next() * total;
      let cumulative = 0;
      const index = weights.findIndex((w) => (cumulative += Math.max(0, w)) > target);
      return index === -1 ? weights.findLastIndex((w) => w > 0) : index;
    },
    shuffle: <T>(items: readonly T[]): T[] => {
      const copy = [...items];
      for (let i = copy.length - 1; i > 0; i -= 1) {
        const j = int(0, i);
        [copy[i], copy[j]] = [copy[j] as T, copy[i] as T];
      }
      return copy;
    },
    sampleWeighted: <T>(items: readonly T[], weights: readonly number[], k: number): T[] =>
      items
        .map((item, i) => ({ item, w: weights[i] ?? 0, u: next() }))
        .filter((entry) => entry.w > 0)
        .map((entry) => ({ item: entry.item, key: entry.u ** (1 / entry.w) }))
        .toSorted((a, b) => b.key - a.key)
        .slice(0, k)
        .map((entry) => entry.item),
  };
}

/** `pws:<seed>:<label>[:<part>]...` (ENGINE.md section 1.2); integers in base 10. */
export function streamKey(
  seed: number,
  label: string,
  ...parts: readonly (string | number)[]
): string {
  return ["pws", seed, label, ...parts].join(":");
}
