import { describe, expect, it } from "vitest";

import { reportHref, runHref, scenarioHref } from "./routes";

describe("page routes (one place for the app's URL shapes)", () => {
  it("builds scenario, run and report paths", () => {
    expect(scenarioHref("s1")).toBe("/scenarios/s1");
    expect(runHref("g1")).toBe("/runs/g1");
    expect(reportHref("r1")).toBe("/reports/r1");
  });

  it("appends query parameters in the given order and skips undefined ones", () => {
    expect(scenarioHref("s1", { tab: "runs", new: "1", variantOf: "g1" })).toBe("/scenarios/s1?tab=runs&new=1&variantOf=g1");
    expect(runHref("g1", { replica: "2", post: undefined })).toBe("/runs/g1?replica=2");
  });

  it("encodes values", () => {
    expect(runHref("g1", { post: "a b&c" })).toBe("/runs/g1?post=a+b%26c");
  });
});
