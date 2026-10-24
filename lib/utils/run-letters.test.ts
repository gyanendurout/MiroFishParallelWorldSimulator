import { describe, expect, it } from "vitest";

import { runLetters } from "./run-letters";

describe("runLetters", () => {
  it("assigns A to the oldest group", () => {
    const letters = runLetters([
      { id: "new", createdAt: "2026-10-18T14:00:00Z" },
      { id: "old", createdAt: "2026-10-15T10:00:00Z" },
      { id: "mid", createdAt: "2026-10-16T10:00:00Z" },
    ]);

    expect([letters.get("old"), letters.get("mid"), letters.get("new")]).toEqual(["A", "B", "C"]);
  });
});
