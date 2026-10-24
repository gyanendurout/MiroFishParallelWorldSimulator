import { NotFoundError } from "@/lib/utils/errors";

const codeOf = (value: unknown): unknown =>
  typeof value === "object" && value !== null && "code" in value ? value.code : undefined;

/** Postgres unique violation (23505), raw or wrapped by drizzle in `cause`. */
export function isUniqueViolation(error: unknown): boolean {
  return codeOf(error) === "23505" || (error instanceof Error && codeOf(error.cause) === "23505");
}

/**
 * Idempotent create (API.md §1.5): replay by requestId, including two identical requests that race
 * (the unique index on request_id makes the loser fail with 23505, then it reads the winner).
 */
export async function createOnce<T>(
  requestId: string | undefined,
  find: (requestId: string) => Promise<T | null>,
  create: () => Promise<T>,
): Promise<{ readonly row: T; readonly replayed: boolean }> {
  const existing = requestId ? await find(requestId) : null;
  if (existing) return { row: existing, replayed: true };
  try {
    return { row: await create(), replayed: false };
  } catch (error) {
    const raced = requestId && isUniqueViolation(error) ? await find(requestId) : null;
    if (raced) return { row: raced, replayed: true };
    throw error;
  }
}

/** The row, or NOT_FOUND naming the subject ("Scenario not found."). */
export async function requireRow<T>(row: Promise<T | null>, subject: string): Promise<T> {
  const value = await row;
  if (value === null) throw new NotFoundError(subject);
  return value;
}
