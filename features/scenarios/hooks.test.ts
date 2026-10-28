import { describe, expect, it } from "vitest";

import { hubSample } from "@/tests/helpers/hub-sample";
import { hubSignature, isHubSettled } from "./hooks";

const fixture = hubSample("sample-scn-launch")!;

describe("isHubSettled", () => {
  it("is false while a run group runs", () => {
    expect(isHubSettled(fixture)).toBe(false);
  });

  it("is true when nothing is in progress", () => {
    const settled = {
      ...fixture,
      runGroups: fixture.runGroups.map((group) => ({ ...group, status: "completed" as const })),
    };

    expect(isHubSettled(settled)).toBe(true);
  });

  it("is false while the scenario is being read", () => {
    const reading = { ...fixture, scenario: { ...fixture.scenario, status: "ingesting" as const } };

    expect(isHubSettled(reading)).toBe(false);
  });
});

describe("hubSignature", () => {
  it("changes with progress so server-rendered bars move", () => {
    const world = { ...fixture.worlds[0]!, status: "building" as const };
    const at = (done: number) => ({
      ...fixture,
      worlds: [{ ...world, progress: { phase: "agents", done, total: 5, updatedAt: "2026-10-18T14:30:00Z" } }],
    });

    expect(hubSignature(at(2))).not.toBe(hubSignature(at(3)));
  });

  it("changes when a status changes", () => {
    const changed = { ...fixture, scenario: { ...fixture.scenario, status: "failed" as const } };

    expect(hubSignature(changed)).not.toBe(hubSignature(fixture));
  });
});
