import { describe, expect, it } from "vitest";

import { toIso, toIsoOrNull } from "./iso";

describe("ISO timestamps at API boundaries (CONVENTIONS.md section 1)", () => {
  it("formats dates as ISO 8601 with milliseconds", () => {
    expect(toIso(new Date(0))).toBe("1970-01-01T00:00:00.000Z");
    expect(toIsoOrNull(new Date("2026-10-18T10:00:00Z"))).toBe("2026-10-18T10:00:00.000Z");
  });

  it("keeps a missing date null", () => {
    expect(toIsoOrNull(null)).toBeNull();
    expect(toIsoOrNull(undefined)).toBeNull();
  });
});
