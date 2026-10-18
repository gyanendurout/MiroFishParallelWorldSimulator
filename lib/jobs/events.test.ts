import { describe, expect, it } from "vitest";

import { eventIds, jobEvent } from "./events";

const RUN = "0192f1b4-0000-7000-8000-0000000000e1";
const GROUP = "0192f1b4-0000-7000-8000-0000000000e2";

describe("job events (API.md section 6.1)", () => {
  it("builds the documented deterministic ids", () => {
    expect(eventIds.runReplica(RUN, 2)).toBe(`run-replica:${RUN}:2`);
    expect(eventIds.extract(RUN, 1)).toBe(`extract:${RUN}:1`);
    expect(eventIds.runStart(GROUP)).toBe(`run-start:${GROUP}`);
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
