import { describe, expect, it } from "vitest";

import {
  INTERVIEW_STATUSES,
  REPORT_STATUSES,
  ROUND_STATUSES,
  RUN_STATUSES,
  SCENARIO_STATUSES,
  WORLD_STATUSES,
} from "@/lib/engine/schemas/enums";
import { InvalidStateError } from "@/lib/utils/errors";

import {
  INTERVIEW_TRANSITIONS,
  REPORT_TRANSITIONS,
  ROUND_TRANSITIONS,
  RUN_TRANSITIONS,
  SCENARIO_TRANSITIONS,
  WORLD_TRANSITIONS,
  assertTransition,
  canTransition,
  deriveGroupStatus,
  type Machine,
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

/** Every `from>to` pair the machine accepts, over all of its states. */
function acceptedPairs<S extends string>(machine: Machine<S>, states: readonly S[]): string[] {
  return states.flatMap((from) =>
    states.filter((to) => canTransition(machine, from, to)).map((to) => `${from}>${to}`),
  );
}

/** The pairs DATA_MODEL.md section 8 draws, plus same-state re-entry (PD-9). */
function documentedPairs<S extends string>(
  states: readonly S[],
  edges: readonly `${S}>${S}`[],
): string[] {
  const drawn = new Set<string>(edges);
  return states.flatMap((from) =>
    states.filter((to) => from === to || drawn.has(`${from}>${to}`)).map((to) => `${from}>${to}`),
  );
}

const machineCase = <S extends string>(
  name: string,
  machine: Machine<S>,
  states: readonly S[],
  edges: readonly `${S}>${S}`[],
) => [name, acceptedPairs(machine, states), documentedPairs(states, edges)] as const;

describe("every state machine matches DATA_MODEL.md section 8", () => {
  it.each([
    machineCase("scenario (8.1)", SCENARIO_TRANSITIONS, SCENARIO_STATUSES, [
      "draft>ingesting",
      "ingesting>ready",
      "ingesting>failed",
      "failed>ingesting",
      "ready>ingesting",
    ]),
    machineCase("world (8.2)", WORLD_TRANSITIONS, WORLD_STATUSES, [
      "queued>building",
      "building>ready",
      "building>failed",
      "failed>queued",
      "ready>queued",
    ]),
    machineCase("run (8.3)", RUN_TRANSITIONS, RUN_STATUSES, [
      "queued>running",
      "queued>cancelled",
      "running>completed",
      "running>completed_partial",
      "running>failed",
      "running>cancelled",
      "failed>queued",
      "cancelled>queued",
    ]),
    machineCase("round (8.3)", ROUND_TRANSITIONS, ROUND_STATUSES, [
      "pending>running",
      "running>settled",
    ]),
    machineCase("report (8.4)", REPORT_TRANSITIONS, REPORT_STATUSES, [
      "queued>generating",
      "generating>ready",
      "generating>partial",
      "generating>failed",
      "partial>generating",
      "failed>queued",
    ]),
    machineCase("interview (8.5)", INTERVIEW_TRANSITIONS, INTERVIEW_STATUSES, [
      "queued>running",
      "running>completed",
      "running>failed",
      "failed>queued",
    ]),
  ])("%s accepts exactly the drawn edges and same-state re-entry", (_name, accepted, drawn) => {
    expect(accepted).toEqual(drawn);
  });
});
