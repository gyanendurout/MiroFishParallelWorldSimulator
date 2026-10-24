// lib/engine/context.test.ts
import { describe, expect, it } from "vitest";

import type { AiClient, StructuredCallArgs } from "@/lib/ai/types";
import { getEnv } from "@/lib/config/env";
import { STEP_GUARD_LIMIT } from "@/lib/config/limits";

import { FEED } from "./constants";
import { engineLimits, withStepSignal } from "./context";

/** Records the signal of every call; never reaches a provider. */
function recordingClient(): { client: AiClient; signals: (AbortSignal | undefined)[] } {
  const signals: (AbortSignal | undefined)[] = [];
  const client: AiClient = {
    provider: "mock",
    structured: async <W, T>(args: StructuredCallArgs<W, T>) => {
      signals.push(args.signal);
      return { value: args.normalize({} as W), status: "ok" as const, calls: [] };
    },
  };
  return { client, signals };
}

const ARGS = { normalize: () => ({}) } as unknown as StructuredCallArgs<object, object>;

describe("engineLimits (G1 review)", () => {
  it("copies FEED_HALF_LIFE_HOURS from the env and the step guard from lib/config", () => {
    const limits = engineLimits({ ...getEnv(), FEED_HALF_LIFE_HOURS: 6 });
    expect([limits.feedHalfLifeHours, limits.stepGuardLimit, STEP_GUARD_LIMIT]).toEqual([
      6, 900, 900,
    ]);
    expect(FEED).not.toHaveProperty("halfLifeHours");
  });
});

describe("withStepSignal (the step deadline reaches every call)", () => {
  it("passes the step signal when a call site omits one", async () => {
    const step = new AbortController();
    const { client, signals } = recordingClient();
    await withStepSignal(client, step.signal).structured(ARGS);
    expect(signals).toEqual([step.signal]);
  });

  it("combines a call site's own signal with the step deadline instead of replacing it", async () => {
    const step = new AbortController();
    const own = new AbortController();
    const { client, signals } = recordingClient();
    await withStepSignal(client, step.signal).structured({ ...ARGS, signal: own.signal });
    const passed = signals[0];
    expect(passed?.aborted).toBe(false);
    step.abort(new Error("deadline"));
    expect([passed?.aborted, (passed?.reason as Error | undefined)?.message]).toEqual([
      true,
      "deadline",
    ]);
  });

  it("keeps the provider name and reuses the step signal when it is passed explicitly", async () => {
    const step = new AbortController();
    const { client, signals } = recordingClient();
    const wrapped = withStepSignal(client, step.signal);
    await wrapped.structured({ ...ARGS, signal: step.signal });
    expect([wrapped.provider, signals[0]]).toEqual(["mock", step.signal]);
  });
});
