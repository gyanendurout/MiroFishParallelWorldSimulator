import { describe, expect, it } from "vitest";

import {
  eventProblem,
  formFromDraft,
  hoursOf,
  replicaNote,
  scheduleRows,
  scheduleSummary,
  startBlocker,
  toCreateRunGroupBody,
  type RunSetupForm,
} from "./run-setup-model";

const LAUNCH_WEEK = [6, 6, 6, 6, 8, 8, 8, 8, 8, 8, 12, 12, 24, 24, 24, 24];

describe("scheduleRows (UI §11.1 schedule editor)", () => {
  it("computes each round's start and label from the hours", () => {
    expect(
      scheduleRows(LAUNCH_WEEK)
        .slice(0, 4)
        .map((row) => [row.round, row.start, row.label]),
    ).toEqual([
      [1, "D1 09:00", "Day 1 · morning"],
      [2, "D1 15:00", "Day 1 · afternoon"],
      [3, "D1 21:00", "Day 1 · evening"],
      [4, "D2 03:00", "Day 2 · night"],
    ]);
    expect(scheduleRows(LAUNCH_WEEK).at(-1)?.label).toBe("Day 8");
  });

  it("summarises the schedule", () => {
    expect(scheduleSummary(LAUNCH_WEEK)).toBe("16 rounds · 192 h · Days 1–8");
  });
});

describe("eventProblem (FR-EVT-03, API R14)", () => {
  it("accepts an event inside the schedule", () => {
    expect(eventProblem({ day: 3, time: "09:00" }, LAUNCH_WEEK)).toBeNull();
  });

  it("names the schedule's days for an event after it", () => {
    expect(eventProblem({ day: 12, time: "09:00" }, LAUNCH_WEEK)).toBe("Day 12 is outside Day 1–8");
  });

  it("rejects an event before the first round", () => {
    expect(eventProblem({ day: 1, time: "08:00" }, LAUNCH_WEEK)).toBe(
      "Day 1 · 08:00 is before the first round (Day 1 · 09:00)",
    );
  });
});

describe("replicaNote (FR-REP-01)", () => {
  it("warns below three replicas", () => {
    expect(replicaNote(2)).toBe("Bands need at least 3 replicas.");
    expect(replicaNote(3)).toBeNull();
  });
});

const BASE: RunSetupForm = {
  requestId: "r1",
  worldId: "w1",
  label: " $219 ",
  variables: { price: 219 },
  preset: "standard",
  schedule: { kind: "preset", preset: "launch-week" },
  replicas: 3,
  maxActivePerRound: 40,
  maxCostUsd: 2,
  events: [],
  baseSeed: 1000,
  paired: true,
  autoReport: true,
};

describe("toCreateRunGroupBody", () => {
  it("builds the R14 body with paired seeds by default", () => {
    expect(toCreateRunGroupBody(BASE)).toEqual({
      requestId: "r1",
      worldId: "w1",
      variant: { label: "$219", description: "", variables: { price: 219 } },
      config: {
        schedule: { kind: "preset", preset: "launch-week" },
        replicas: 3,
        maxActivePerRound: 40,
        maxCostUsd: 2,
        preset: "standard",
      },
      events: [],
      baseSeed: 1000,
      autoReport: true,
    });
  });

  it("omits the base seed when unpaired and the preset when custom; keeps the variant source", () => {
    const body = toCreateRunGroupBody({
      ...BASE,
      preset: "custom",
      paired: false,
      clonedFromId: "g0",
    });

    expect(body.baseSeed).toBeUndefined();
    expect(body.config).not.toHaveProperty("preset");
    expect(body.clonedFromId).toBe("g0");
  });
});

describe("formFromDraft (Create variant, FR-EVT-05)", () => {
  it("round-trips a body into a form with an empty label and the pairing kept", () => {
    const body = toCreateRunGroupBody({ ...BASE, clonedFromId: "g0" });
    const form = formFromDraft(body, "r2", 5, BASE);

    expect(form).toMatchObject({ label: "", requestId: "r2", paired: true, baseSeed: 1000, clonedFromId: "g0", preset: "standard", variables: { price: 219 } });
  });

  it("reads an unpaired draft as unpaired and falls back to the scenario seed", () => {
    const body = toCreateRunGroupBody({ ...BASE, paired: false });

    expect(formFromDraft(body, "r2", 5, BASE)).toMatchObject({ paired: false, baseSeed: 5 });
  });
});

describe("startBlocker", () => {
  const event = { day: 1, time: "12:00", title: "Launch", content: "Post", authorKind: "brand" as const, platform: "feed" as const };

  it("names the first thing in the way", () => {
    expect(startBlocker({ label: " ", events: [] }, [], false)).toBe("Give the run a label.");
    expect(startBlocker({ label: "A", events: [event] }, ["Day 12 is outside Day 1–8"], false)).toBe("Fix the events marked above.");
    expect(startBlocker({ label: "A", events: [{ ...event, title: "" }] }, [null], false)).toBe("Every event needs a title and content.");
    expect(startBlocker({ label: "A", events: [event] }, [null], true)).toMatch(/cost cap/);
  });

  it("is null when the run can start", () => {
    expect(startBlocker({ label: "A", events: [event] }, [null], false)).toBeNull();
  });
});

describe("hoursOf", () => {
  it("reads custom hours directly and preset hours from the table, cut to `rounds`", () => {
    expect(hoursOf({ kind: "custom", hours: [6, 6] }, {})).toEqual([6, 6]);
    expect(hoursOf({ kind: "preset", preset: "uniform-12h", rounds: 2 }, { "uniform-12h": [1, 2, 3] })).toEqual([1, 2]);
    expect(hoursOf({ kind: "preset", preset: "launch-week" }, {})).toEqual([]);
  });
});
