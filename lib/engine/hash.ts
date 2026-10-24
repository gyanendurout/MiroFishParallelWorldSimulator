// lib/engine/hash.ts
import { createHash } from "node:crypto";

import { InternalError } from "@/lib/utils/errors";

import { round9 } from "./math";

export function sha256Hex(text: string): string {
  return createHash("sha256").update(text, "utf8").digest("hex");
}

const isPlainObject = (value: object): boolean => {
  const proto: unknown = Object.getPrototypeOf(value);
  return proto === Object.prototype || proto === null;
};

/** Digests must never depend on a lossy encoding, so anything JSON cannot represent exactly is a bug. */
function refuse(what: string, path: string): never {
  throw new InternalError(
    `canonicalJson cannot encode ${what} at ${path === "" ? "the root" : path}.`,
  );
}

function canonicalNumber(value: number, path: string): number {
  if (!Number.isFinite(value)) refuse("a non-finite number", path);
  return Number.isInteger(value) ? value : round9(value);
}

function canonicalRecord(value: object, path: string): Record<string, unknown> {
  const entries = Object.entries(value)
    .filter(([, v]) => v !== undefined)
    .toSorted(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0));
  return Object.fromEntries(
    entries.map(([k, v]) => [k, canonical(v, path === "" ? k : `${path}.${k}`)]),
  );
}

function canonical(value: unknown, path: string): unknown {
  if (value === null || typeof value === "string" || typeof value === "boolean") return value;
  if (typeof value === "number") return canonicalNumber(value, path);
  if (Array.isArray(value))
    return value.map((v, i) => (v === undefined ? null : canonical(v, `${path}[${i}]`)));
  if (typeof value === "object" && isPlainObject(value)) return canonicalRecord(value, path);
  return refuse(typeof value === "object" ? "a non-plain object" : `a ${typeof value}`, path);
}

/**
 * Sorted keys, undefined object fields dropped (undefined array items become null), integers exact and
 * fractional numbers at 9 significant digits (DM §9 rule 5). Non-finite numbers, non-plain objects (Date,
 * Map, class instances), functions, symbols, bigints and an undefined root throw InternalError.
 */
export function canonicalJson(value: unknown): string {
  return JSON.stringify(canonical(value, ""));
}
