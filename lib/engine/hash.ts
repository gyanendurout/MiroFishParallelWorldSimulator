// lib/engine/hash.ts
import { createHash } from "node:crypto";

import { round9 } from "./math";

export function sha256Hex(text: string): string {
  return createHash("sha256").update(text, "utf8").digest("hex");
}

function canonical(value: unknown): unknown {
  if (typeof value === "number") return round9(value);
  if (Array.isArray(value)) return value.map((v) => (v === undefined ? null : canonical(v)));
  if (value !== null && typeof value === "object") {
    const entries = Object.entries(value as Record<string, unknown>)
      .filter(([, v]) => v !== undefined)
      .toSorted(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0));
    return Object.fromEntries(entries.map(([k, v]) => [k, canonical(v)]));
  }
  return value;
}
/** Sorted keys, undefined dropped, numbers at 9 significant digits (DM §9 rule 5). */
export function canonicalJson(value: unknown): string {
  return JSON.stringify(canonical(value));
}
