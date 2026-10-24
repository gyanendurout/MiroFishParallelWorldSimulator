import { describe, expect, it } from "vitest";

import { hubFixture } from "./hub-fixture";
import { hubSignature, isHubSettled } from "./hooks";

const fixture = hubFixture("fx-scn-launch")!;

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
  it("changes when a status changes", () => {
    const changed = { ...fixture, scenario: { ...fixture.scenario, status: "failed" as const } };

    expect(hubSignature(changed)).not.toBe(hubSignature(fixture));
  });
});
