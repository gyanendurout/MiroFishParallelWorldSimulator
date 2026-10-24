import { describe, expect, it } from "vitest";

import { isCurrentPath } from "./nav-link";

describe("isCurrentPath (segment-boundary match)", () => {
  it("matches the root only on the root", () => {
    expect(isCurrentPath("/", "/")).toBe(true);
    expect(isCurrentPath("/settings", "/")).toBe(false);
  });

  it("matches the destination and its sub-pages", () => {
    expect(isCurrentPath("/settings", "/settings")).toBe(true);
    expect(isCurrentPath("/settings/models", "/settings")).toBe(true);
  });

  it("does not match a sibling that only shares a prefix", () => {
    expect(isCurrentPath("/settings-archive", "/settings")).toBe(false);
  });
});
