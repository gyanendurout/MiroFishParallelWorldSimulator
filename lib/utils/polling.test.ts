import { describe, expect, it, vi } from "vitest";

import {
  advancePoll,
  INITIAL_POLL_STATE,
  nextPollDelay,
  pollOnce,
  PollFailure,
  shouldShowPollError,
  type PollOutcome,
} from "./polling";

const run = (outcomes: readonly PollOutcome[]) => outcomes.reduce(advancePoll, INITIAL_POLL_STATE);
const ok = (data: unknown, etag: string) =>
  new Response(JSON.stringify({ ok: true, data }), { status: 200, headers: { etag } });

describe("cadence (API.md §1.4)", () => {
  it("polls every 2.5 s while things change", () => {
    expect(nextPollDelay(run(["changed", "changed"]))).toBe(2_500);
  });

  it("backs off 5 s then 10 s after three unchanged polls, and resets on change", () => {
    expect(nextPollDelay(run(["unchanged", "unchanged"]))).toBe(2_500);
    expect(nextPollDelay(run(["unchanged", "unchanged", "unchanged"]))).toBe(5_000);
    expect(nextPollDelay(run(Array<PollOutcome>(5).fill("unchanged")))).toBe(10_000);
    expect(nextPollDelay(run(["unchanged", "unchanged", "unchanged", "changed"]))).toBe(2_500);
  });

  it("backs off 2.5 → 5 → 10 → 20 s on errors and shows the error after three", () => {
    const delays = [1, 2, 3, 4, 5].map((n) =>
      nextPollDelay(run(Array<PollOutcome>(n).fill("error"))),
    );

    expect(delays).toEqual([2_500, 5_000, 10_000, 20_000, 20_000]);
    expect(shouldShowPollError(run(["error", "error"]))).toBe(false);
    expect(shouldShowPollError(run(["error", "error", "error"]))).toBe(true);
  });

  it("clears the error streak on the next good poll", () => {
    expect(run(["error", "error", "unchanged"]).errorStreak).toBe(0);
  });
});

describe("pollOnce", () => {
  const cursor = { etag: 'W/"1"', latest: { v: 1 }, state: INITIAL_POLL_STATE };

  it("sends If-None-Match and keeps the latest data on 304", async () => {
    const fetchImpl = vi.fn().mockResolvedValue(new Response(null, { status: 304 }));

    const next = await pollOnce("/api/run-groups/g1", cursor, { fetchImpl });

    expect(fetchImpl).toHaveBeenCalledWith("/api/run-groups/g1", {
      headers: { "if-none-match": 'W/"1"' },
      cache: "no-store",
    });
    expect(next.latest).toBe(cursor.latest);
    expect(next.state.unchangedStreak).toBe(1);
  });

  it("sends no If-None-Match before the first ETag", async () => {
    const fetchImpl = vi.fn().mockResolvedValue(ok({ v: 2 }, 'W/"2"'));

    await pollOnce("/x", { ...cursor, etag: null }, { fetchImpl });

    expect(fetchImpl).toHaveBeenCalledWith("/x", { headers: {}, cache: "no-store" });
  });

  it("stores the new data and ETag on 200", async () => {
    const next = await pollOnce("/x", cursor, {
      fetchImpl: vi.fn().mockResolvedValue(ok({ v: 2 }, 'W/"2"')),
    });

    expect(next).toEqual({ etag: 'W/"2"', latest: { v: 2 }, state: INITIAL_POLL_STATE });
  });

  it("treats an identical version as unchanged", async () => {
    const next = await pollOnce("/x", cursor, {
      fetchImpl: vi.fn().mockResolvedValue(ok({ v: 1 }, 'W/"3"')),
      versionOf: (data: { v: number }) => String(data.v),
    });

    expect(next.state.unchangedStreak).toBe(1);
  });

  it("fails with the last good data kept and the error counted", async () => {
    const body = { ok: false, error: { code: "UPSTREAM_DB", message: "Database unreachable" } };
    const failing = vi.fn().mockResolvedValue(new Response(JSON.stringify(body), { status: 503 }));

    const error = await pollOnce("/x", cursor, { fetchImpl: failing }).catch(
      (caught: unknown) => caught,
    );

    expect(error).toBeInstanceOf(PollFailure);
    expect((error as PollFailure).code).toBe("UPSTREAM_DB");
    expect((error as PollFailure).cursor.latest).toBe(cursor.latest);
    expect((error as PollFailure).cursor.state.errorStreak).toBe(1);
  });

  it("reports a network failure and a non-envelope body", async () => {
    const offline = vi.fn().mockRejectedValue(new TypeError("Failed to fetch"));
    const html = vi.fn().mockResolvedValue(new Response("<html>", { status: 502 }));

    const network = await pollOnce("/x", cursor, { fetchImpl: offline }).catch((e: unknown) => e);
    const garbled = await pollOnce("/x", cursor, { fetchImpl: html }).catch((e: unknown) => e);

    expect((network as PollFailure).code).toBe("NETWORK");
    expect((garbled as PollFailure).message).toBe("Unexpected response (502)");
  });
});
