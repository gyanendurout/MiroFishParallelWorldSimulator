import { describe, expect, it } from "vitest";

import { interviewHref, parseParams } from "./url-state";

describe("interview URL state (PD-24)", () => {
  it("defaults to the chat tab and replica 0", () => {
    expect(parseParams({}, 3)).toEqual({ tab: "chat", replica: 0, agent: null, interview: null, panel: null });
  });

  it("reads tab, replica and ids", () => {
    expect(parseParams({ tab: "panel", replica: "2", panel: "sample-int-panel" }, 3)).toMatchObject({ tab: "panel", replica: 2, panel: "sample-int-panel" });
    expect(parseParams({ agent: ["a1", "a2"] }, 3).agent).toBe("a1");
  });

  it("falls back for a replica outside the group and for malformed ids", () => {
    expect(parseParams({ replica: "5" }, 3).replica).toBe(0);
    expect(parseParams({ replica: "-1" }, 3).replica).toBe(0);
    expect(parseParams({ replica: "x" }, 3).replica).toBe(0);
    expect(parseParams({ agent: "<script>" }, 3).agent).toBeNull();
  });

  it("builds hrefs that keep only the ids of the open tab", () => {
    const base = { tab: "chat" as const, replica: 1, agent: "a1", interview: "i1", panel: "p1" };

    expect(interviewHref("g1", base)).toBe("/runs/g1/interview?tab=chat&replica=1&agent=a1&interview=i1");
    expect(interviewHref("g1", { ...base, tab: "panel" })).toBe("/runs/g1/interview?tab=panel&replica=1&panel=p1");
  });
});
