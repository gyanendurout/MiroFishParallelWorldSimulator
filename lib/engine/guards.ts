// lib/engine/guards.ts
import { InternalError, NotFoundError } from "@/lib/utils/errors";

/** Returns the value or throws NotFoundError (non-retryable) naming what was missing. */
export function must<T>(value: T | null | undefined, what: string): T {
  if (value === null || value === undefined) throw new NotFoundError(what); // message: "<what> not found."
  return value;
}
/** Exhaustiveness guard: an unhandled union member is a bug, so it surfaces as INTERNAL (lib/utils/errors). */
export function assertNever(value: never): never {
  throw new InternalError(`Unexpected value: ${JSON.stringify(value)}`);
}
