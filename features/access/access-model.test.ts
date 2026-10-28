import { describe, expect, it } from "vitest";

import { accessOutcome, nextParam } from "./access-model";

describe("nextParam (the page only forwards where the proxy sent the visitor)", () => {
  it("reads a single value, or the first of several", () => {
    expect(nextParam("/scenarios/abc")).toBe("/scenarios/abc");
    expect(nextParam(["/a", "/b"])).toBe("/a");
  });

  it("is undefined when absent or empty", () => {
    expect(nextParam(undefined)).toBeUndefined();
    expect(nextParam("")).toBeUndefined();
  });
});

describe("accessOutcome (R32 envelope → what the form does)", () => {
  it("goes to the server-checked next on success", () => {
    expect(accessOutcome({ ok: true, data: { next: "/scenarios" } })).toEqual({ kind: "go", next: "/scenarios" });
  });

  it("shows the generic line for a wrong code, whatever the server said", () => {
    expect(accessOutcome({ ok: false, error: { code: "UNAUTHORIZED", message: "That code didn't work." } })).toEqual({
      kind: "error",
      message: "That code didn’t work.",
    });
  });

  it("asks for another try when the request itself failed", () => {
    expect(accessOutcome({ ok: false, error: { code: "INTERNAL", message: "boom" } })).toEqual({
      kind: "error",
      message: "Something went wrong. Try again in a moment.",
    });
  });

  it("treats a malformed response as a failed request", () => {
    expect(accessOutcome({ nope: 1 })).toEqual({ kind: "error", message: "Something went wrong. Try again in a moment." });
    expect(accessOutcome(null)).toEqual({ kind: "error", message: "Something went wrong. Try again in a moment." });
  });
});
