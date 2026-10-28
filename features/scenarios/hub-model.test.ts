import { describe, expect, it } from "vitest";

import { hubSample } from "@/tests/helpers/hub-sample";
import { hubMeta, hubPill, pipeline, primaryAction, type HubState } from "./hub-model";

const hub = (overrides: Partial<HubState>): HubState => ({
  scenarioId: "s1",
  status: "ready",
  knowledgeStale: false,
  seedCount: 3,
  entityCount: 214,
  world: { id: "w1", status: "ready", agents: 80 },
  runGroupCount: 0,
  latestReport: null,
  ...overrides,
});

describe("primaryAction (UI §6.3: the primary action follows the pipeline)", () => {
  it.each([
    [{ status: "draft", seedCount: 0, world: null }, "Add seeds"],
    [{ status: "draft", world: null }, "Extract knowledge"],
    [{ status: "failed", world: null }, "Retry extraction"],
    [{ knowledgeStale: true }, "Re-extract"],
    [{ world: null }, "Build world"],
    [{ world: { id: "w1", status: "failed", agents: 80 } }, "Retry build"],
    [{}, "Start run"],
    [{ runGroupCount: 2, latestReport: { id: "r1", status: "ready" } }, "Read latest report"],
  ] as const)("is %o → %s", (overrides, label) => {
    expect(primaryAction(hub(overrides as Partial<HubState>))?.label).toBe(label);
  });

  it("offers nothing while knowledge is being mapped or the world is building", () => {
    expect(primaryAction(hub({ status: "ingesting", world: null }))).toBeNull();
    expect(primaryAction(hub({ world: { id: "w1", status: "building", agents: 80 } }))).toBeNull();
  });
});

describe("hubPill and hubMeta", () => {
  const fixture = hubSample("sample-scn-launch")!;

  it("reads the newest run group once a world is ready", () => {
    expect(hubPill(fixture).status).toBe("running");
  });

  it("reads extraction first", () => {
    const hub = { ...fixture, scenario: { ...fixture.scenario, status: "ingesting" as const } };

    expect(hubPill(hub).status).toBe("mapping");
  });

  it("shows a failed world build as failed", () => {
    const worlds = fixture.worlds.map((w) => ({ ...w, status: "failed" as const }));

    expect(hubPill({ ...fixture, worlds }).status).toBe("failed");
  });

  it("writes the readout line", () => {
    expect(hubMeta(fixture)).toEqual([
      "3 seeds",
      "214 entities",
      "80 agents",
      "3 runs",
      "$1.96",
      "created Oct 14, 2026",
    ]);
  });
});

describe("pipeline checklist", () => {
  it("marks steps done with their counts", () => {
    expect(
      pipeline(hub({ runGroupCount: 2 })).map((step) => [step.label, step.done, step.count]),
    ).toEqual([
      ["Seeds", true, "3"],
      ["Knowledge", true, "214"],
      ["World", true, "80 agents"],
      ["Runs", true, "2"],
    ]);
  });
});
