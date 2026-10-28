import { z } from "zod";

const Envelope = z.union([
  z.object({ ok: z.literal(true), data: z.object({ next: z.string() }) }),
  z.object({ ok: z.literal(false), error: z.object({ code: z.string() }) }),
]);

export type AccessOutcome =
  | Readonly<{ kind: "go"; next: string }>
  | Readonly<{ kind: "error"; message: string }>;

const WRONG_CODE = "That code didn’t work.";
export const FAILED_MESSAGE = "Something went wrong. Try again in a moment.";

/** `?next=` as one string; the server re-checks it (`safeNext`) before the form navigates. */
export function nextParam(value: string | readonly string[] | undefined): string | undefined {
  const first = Array.isArray(value) ? value[0] : value;
  return typeof first === "string" && first !== "" ? first : undefined;
}

/** R32: a mismatch is one generic line (FR-ACC-03: no hint about the code); anything else is not blamed on the code. */
export function accessOutcome(raw: unknown): AccessOutcome {
  const parsed = Envelope.safeParse(raw);
  if (!parsed.success) return { kind: "error", message: FAILED_MESSAGE };
  const result = parsed.data;
  if (result.ok) return { kind: "go", next: result.data.next };
  return { kind: "error", message: result.error.code === "UNAUTHORIZED" ? WRONG_CODE : FAILED_MESSAGE };
}
