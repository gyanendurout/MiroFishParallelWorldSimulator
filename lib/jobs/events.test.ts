import { describe, expect, it } from "vitest";

import { eventIds, jobEvent, parseJobEvent, tryParseJobEvent } from "./events";

const RUN = "0192f1b4-0000-7000-8000-0000000000e1";
const GROUP = "0192f1b4-0000-7000-8000-0000000000e2";

describe("job events (API.md section 6.1)", () => {
  it("builds the documented deterministic ids", () => {
    expect(eventIds.runReplica(RUN, 2)).toBe(`run-replica:${RUN}:2`);
    expect(eventIds.extract(RUN, 1)).toBe(`extract:${RUN}:1`);
    expect(eventIds.runStart(GROUP)).toBe(`run-start:${GROUP}`);
  });

  it("builds the id of every other event in the catalogue", () => {
    expect([
      eventIds.worldBuild(RUN, 2),
      eventIds.runCancel(RUN),
      eventIds.runCancel(RUN, 2),
      eventIds.runFollowUp(RUN, 2),
      eventIds.report(RUN, 3),
      eventIds.panel(RUN, 1),
    ]).toEqual([`world-build:${RUN}:2`, `run-cancel:${RUN}`, `run-cancel:${RUN}:2`, `run-followup:${RUN}:2`, `report:${RUN}:3`, `panel:${RUN}:1`]);
  });

  it("parses a received payload, keeping its id or defaulting it to empty", () => {
    const data = { runGroupId: GROUP };

    expect(parseJobEvent("run/start.requested", { id: "run-start:x", data })).toEqual({
      name: "run/start.requested",
      data,
      id: "run-start:x",
    });
    expect(parseJobEvent("run/start.requested", { data }).id).toBe("");
    expect(() => parseJobEvent("run/start.requested", { data: { runGroupId: 7 } })).toThrow();
  });

  it("parses without throwing for failure handlers: null for an invalid payload", () => {
    const valid = tryParseJobEvent("interview/panel.requested", {
      id: "panel:x:1",
      data: { interviewId: RUN },
    });

    expect(valid).toEqual({
      name: "interview/panel.requested",
      data: { interviewId: RUN },
      id: "panel:x:1",
    });
    expect(tryParseJobEvent("interview/panel.requested", { data: { interviewId: "x" } })).toBe(
      null,
    );
    expect(tryParseJobEvent("interview/panel.requested", { data: { interviewId: RUN } })?.id).toBe(
      "",
    );
  });

  it("validates payloads when an event is built", () => {
    const event = jobEvent(
      "run/replica.requested",
      { runGroupId: GROUP, runId: RUN, resume: false },
      eventIds.runReplica(RUN, 1),
    );

    expect(event).toEqual({
      name: "run/replica.requested",
      data: { runGroupId: GROUP, runId: RUN, resume: false },
      id: `run-replica:${RUN}:1`,
    });
    expect(() => jobEvent("run/start.requested", { runGroupId: "not-a-uuid" }, "x")).toThrow();
  });
});
