import { readFileSync } from "node:fs";
import path from "node:path";

import { describe, expect, it } from "vitest";

import {
  CHECKPOINT_MAX_RUNTIME_S,
  ROUTE_MAX_DURATION_S,
  SAFETY_MARGIN_S,
  STEP_BUDGET_S,
} from "./limits";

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
