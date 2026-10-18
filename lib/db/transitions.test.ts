import { describe, expect, it } from "vitest";

import { InvalidStateError } from "@/lib/utils/errors";

import {
  RUN_TRANSITIONS,
  SCENARIO_TRANSITIONS,
  assertTransition,
  canTransition,
  deriveGroupStatus,
  type RunOutcome,
} from "./transitions";

const run = (
  status: RunOutcome["status"],
  partialReason: RunOutcome["partialReason"] = null,
): RunOutcome => ({
  status,
  partialReason,
});

describe("state machines", () => {
  it("allows the documented transitions and same-state re-entry", () => {
    expect(canTransition(SCENARIO_TRANSITIONS, "draft", "ingesting")).toBe(true);
    expect(canTransition(RUN_TRANSITIONS, "failed", "queued")).toBe(true);
    expect(canTransition(RUN_TRANSITIONS, "running", "running")).toBe(true);
  });

  it("rejects an invalid transition with a CONFLICT error naming both states", () => {
    let caught: unknown;
    try {
      assertTransition("run", RUN_TRANSITIONS, "completed", "running");
    } catch (error) {
      caught = error;
    }

    expect(caught).toBeInstanceOf(InvalidStateError);
    expect((caught as InvalidStateError).toEnvelope()).toEqual({
      ok: false,
      error: {
        code: "CONFLICT",
        message: "Cannot move run from completed to running.",
        details: { reason: "invalid_transition", status: "completed" },
      },
    });
  });
});

describe("deriveGroupStatus (DATA_MODEL.md section 8.3)", () => {
  it.each([
    [[run("queued"), run("queued")], { status: "queued", partialReason: null }],
    [[run("completed"), run("running")], { status: "running", partialReason: null }],
    [[run("completed"), run("queued")], { status: "running", partialReason: null }],
    [[run("completed"), run("completed")], { status: "completed", partialReason: null }],
    [
      [run("completed"), run("completed_partial", "cost_cap")],
      { status: "completed_partial", partialReason: "cost_cap" },
    ],
    [
      [run("completed_partial", "cost_cap"), run("completed_partial", "step_budget")],
      { status: "completed_partial", partialReason: "replicas_incomplete" },
    ],
    [
      [run("completed"), run("failed")],
      { status: "completed_partial", partialReason: "replicas_incomplete" },
    ],
    [[run("failed"), run("cancelled")], { status: "failed", partialReason: null }],
    [[run("cancelled"), run("cancelled")], { status: "cancelled", partialReason: null }],
  ] as const)("%j -> %j", (runs, expected) => {
    expect(deriveGroupStatus(runs)).toEqual(expected);
  });
});
