// lib/engine/guards.ts
import { InternalError, NotFoundError } from "@/lib/utils/errors";

/** Returns the value or throws NotFoundError (non-retryable) naming what was missing. */
export function must<T>(value: T | null | undefined, what: string): T {
  if (value === null || value === undefined) throw new NotFoundError(what); // message: "<what> not found."
  return value;
}
/**
 * Exhaustiveness guard: an unhandled union member is a bug, so it surfaces as INTERNAL (lib/utils/errors).
 * The message names only the value's type: the value itself may carry prompt or seed text, and may not serialise.
 */
export function assertNever(value: never): never {
  throw new InternalError(`Unexpected value of type ${typeof value}.`);
}
