/**
 * Client polling rules (API.md §1.4), pure so hooks stay thin: 2.5 s while changing; after three unchanged polls
 * (304 or same version) 5 s then 10 s; errors 2.5 → 5 → 10 → 20 s and an inline error after three; last good data
 * kept.
 */
export const POLL_BASE_MS = 2_500;
const IDLE_STEPS_MS = [2_500, 5_000, 10_000] as const;
const ERROR_STEPS_MS = [2_500, 5_000, 10_000, 20_000] as const;
const ERROR_STATE_AFTER = 3;
/** Unchanged polls kept at the base rate before backing off ("three consecutive" = the third one backs off). */
const UNCHANGED_AT_BASE = 2;
const HTTP_NOT_MODIFIED = 304;

export type PollState = Readonly<{ unchangedStreak: number; errorStreak: number }>;
export type PollOutcome = "changed" | "unchanged" | "error";
export type PollCursor<T> = Readonly<{ etag: string | null; latest: T; state: PollState }>;

export const INITIAL_POLL_STATE: PollState = { unchangedStreak: 0, errorStreak: 0 };

export function advancePoll(state: PollState, outcome: PollOutcome): PollState {
  switch (outcome) {
    case "changed":
      return INITIAL_POLL_STATE;
    case "unchanged":
      return { unchangedStreak: state.unchangedStreak + 1, errorStreak: 0 };
    case "error":
      return { ...state, errorStreak: state.errorStreak + 1 };
  }
}

const stepAt = (steps: readonly number[], index: number): number =>
  steps[Math.min(Math.max(0, index), steps.length - 1)] ?? POLL_BASE_MS;

export function nextPollDelay(state: PollState): number {
  if (state.errorStreak > 0) return stepAt(ERROR_STEPS_MS, state.errorStreak - 1);
  return stepAt(IDLE_STEPS_MS, state.unchangedStreak - UNCHANGED_AT_BASE);
}

export function shouldShowPollError(state: PollState): boolean {
  return state.errorStreak >= ERROR_STATE_AFTER;
}

export class PollFailure extends Error {
  readonly cursor: PollCursor<unknown>;
  readonly code: string;

  constructor(code: string, message: string, cursor: PollCursor<unknown>) {
    super(message);
    this.name = "PollFailure";
    this.code = code;
    this.cursor = cursor;
  }
}

type Envelope<T> = { ok: true; data: T } | { ok: false; error: { code: string; message: string } };

function isEnvelope<T>(body: unknown): body is Envelope<T> {
  return (
    typeof body === "object" &&
    body !== null &&
    "ok" in body &&
    typeof (body as { ok: unknown }).ok === "boolean"
  );
}

type PollOptions<T> = Readonly<{ fetchImpl?: typeof fetch; versionOf?: (data: T) => string }>;

/** One poll: 304 keeps `latest`; fresh data replaces it; failures throw a PollFailure that carries the next cursor. */
export async function pollOnce<T>(
  url: string,
  cursor: PollCursor<T>,
  { fetchImpl = fetch, versionOf }: PollOptions<T> = {},
): Promise<PollCursor<T>> {
  const failed = (code: string, message: string) =>
    new PollFailure(code, message, { ...cursor, state: advancePoll(cursor.state, "error") });
  let response: Response;
  try {
    const headers: Record<string, string> = cursor.etag ? { "if-none-match": cursor.etag } : {};
    response = await fetchImpl(url, { headers, cache: "no-store" });
  } catch (error) {
    throw failed("NETWORK", error instanceof Error ? error.message : "Network error");
  }
  if (response.status === HTTP_NOT_MODIFIED) {
    return { ...cursor, state: advancePoll(cursor.state, "unchanged") };
  }
  const body: unknown = await response.json().catch(() => null);
  if (!isEnvelope<T>(body))
    throw failed("BAD_RESPONSE", `Unexpected response (${response.status})`);
  if (!body.ok) throw failed(body.error.code, body.error.message);
  const changed = !versionOf || versionOf(body.data) !== versionOf(cursor.latest);
  return {
    etag: response.headers.get("etag"),
    latest: body.data,
    state: advancePoll(cursor.state, changed ? "changed" : "unchanged"),
  };
}
