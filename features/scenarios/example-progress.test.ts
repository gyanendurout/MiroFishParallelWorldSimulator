import { describe, expect, it } from "vitest";

import { exampleProgress } from "./example-progress";

describe("exampleProgress (tryExampleAction stage → toast and landing tab)", () => {
  it("says the baseline run started and lands on the Runs tab", () => {
    expect(exampleProgress("scn-1", "running")).toEqual({
      message: "Example started: the baseline run is playing.",
      href: "/scenarios/scn-1?tab=runs",
    });
  });

  it.each(["extracting", "ready", "building_world"] as const)(
    "keeps the visitor on the hub overview while the pipeline is at %s",
    (stage) => {
      const progress = exampleProgress("scn-1", stage);

      expect(progress.href).toBe("/scenarios/scn-1");
      expect(progress.message).toMatch(/^Example started: /);
    },
  );

  it("names what is happening at each stage", () => {
    expect(exampleProgress("s", "extracting").message).toBe("Example started: reading its seeds.");
    expect(exampleProgress("s", "ready").message).toBe("Example started: the world is next.");
    expect(exampleProgress("s", "building_world").message).toBe("Example started: building the world.");
  });
});
