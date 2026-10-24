// lib/engine/metrics/gini.ts
import { mean } from "../math";

/** G = Σ_i Σ_j |x_i − x_j| / (2 n² x̄); 0 when n < 2 or x̄ = 0 (ENGINE §13.1). */
export function gini(values: readonly number[]): number {
  const n = values.length;
  const avg = mean(values) ?? 0;
  if (n < 2 || avg === 0) return 0;
  let total = 0;
  for (const a of values) for (const b of values) total += Math.abs(a - b);
  return total / (2 * n * n * avg);
}
