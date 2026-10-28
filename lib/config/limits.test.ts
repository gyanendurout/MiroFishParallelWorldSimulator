import { readFileSync } from "node:fs";
import path from "node:path";

import { describe, expect, it } from "vitest";

import {
  API_LIMITS,
  CHECKPOINT_MAX_RUNTIME_S,
  ENV_TUNABLES,
  INGEST_LIMITS,
  ROUTE_MAX_DURATION_S,
  SAFETY_MARGIN_S,
  STEP_BUDGET_S,
} from "./limits";

/** Vercel Functions refuse request bodies above 4.5 MB. */
const VERCEL_BODY_LIMIT_BYTES = 4_500_000;

describe("orchestration time budget", () => {
  it("lets a step that starts at the checkpoint deadline finish inside the route cap", () => {
    expect(CHECKPOINT_MAX_RUNTIME_S + STEP_BUDGET_S + SAFETY_MARGIN_S).toBeLessThanOrEqual(
      ROUTE_MAX_DURATION_S,
    );
    expect(CHECKPOINT_MAX_RUNTIME_S).toBeGreaterThan(0);
  });

  it("matches the literal maxDuration exported by the Inngest route", () => {
    const route = readFileSync(
      path.join(process.cwd(), "app", "api", "inngest", "route.ts"),
      "utf8",
    );
    const literal = /export const maxDuration = (\d+);/.exec(route)?.[1];

    expect(Number(literal)).toBe(ROUTE_MAX_DURATION_S);
  });
});

describe("environment tunables (ENGINE.md section 20)", () => {
  // Zod applies `.default()` without validating it, so an out-of-range default would pass silently.
  it.each(Object.entries(ENV_TUNABLES))("%s has its default inside its range", (_key, spec) => {
    expect(spec.default).toBeGreaterThanOrEqual(spec.min);
    if ("max" in spec) expect(spec.default).toBeLessThanOrEqual(spec.max);
  });

  it.each(Object.entries(ENV_TUNABLES).filter(([, spec]) => spec.integer))(
    "%s is a whole-number tunable with whole-number bounds",
    (_key, spec) => {
      const bounds = "max" in spec ? [spec.default, spec.min, spec.max] : [spec.default, spec.min];

      expect(bounds.every(Number.isInteger)).toBe(true);
    },
  );
});

describe("API limits (API.md section 1.6)", () => {
  it("match the documented values", () => {
    expect(API_LIMITS).toEqual({
      MAX_UPLOAD_REQUEST_BYTES: 4_400_000,
      MAX_JSON_BODY_BYTES: 1_048_576,
      MAX_EVENTS: 24,
      MAX_ACTIVE_PER_ROUND: 120,
      MAX_ROUND_HOURS: 48,
      MAX_CHAT_TURNS: 40,
      MAX_PANEL_AGENTS: 300,
      MAX_PANEL_QUESTIONS: 20,
      MAX_REPORT_GROUPS: 4,
      GRAPH_NODE_LIMIT: 2_000,
      GRAPH_FACT_LIMIT: 100,
      LOG_PAGE_DEFAULT: 100,
      LOG_PAGE_MAX: 200,
      LIVE_POSTS_MAX: 100,
      EXAMPLE_WAIT_MS: 240_000,
      EXAMPLE_GRACE_MS: 4_000,
    });
  });

  it("keep the upload request cap between one file and Vercel's 4.5 MB body limit", () => {
    expect(API_LIMITS.MAX_UPLOAD_REQUEST_BYTES).toBeGreaterThan(INGEST_LIMITS.maxUploadBytes);
    expect(API_LIMITS.MAX_UPLOAD_REQUEST_BYTES).toBeLessThan(VERCEL_BODY_LIMIT_BYTES);
  });

  it("leave env-overridable limits to getEnv() (cross-lane addendum)", () => {
    expect(Object.keys(API_LIMITS).filter((key) => key in ENV_TUNABLES)).toEqual([]);
  });

  it("cap active agents per round at the ceiling of the env default", () => {
    expect(API_LIMITS.MAX_ACTIVE_PER_ROUND).toBe(ENV_TUNABLES.DEFAULT_MAX_ACTIVE_PER_ROUND.max);
  });
});
