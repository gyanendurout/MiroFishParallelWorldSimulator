import { describe, expect, it } from "vitest";

import { tabFromParam } from "./hub-tabs-model";

describe("tabFromParam (PD-24: tabs are URL state)", () => {
  it("accepts a known tab, first value of a repeated param", () => {
    expect(tabFromParam("world")).toBe("world");
    expect(tabFromParam(["runs", "world"])).toBe("runs");
  });

  it("falls back to overview for anything else", () => {
    expect(tabFromParam(undefined)).toBe("overview");
    expect(tabFromParam("nope")).toBe("overview");
  });
});
