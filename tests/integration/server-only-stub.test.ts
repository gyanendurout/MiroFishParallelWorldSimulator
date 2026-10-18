import { describe, expect, it } from "vitest";

describe("the Vitest environment (TESTING.md section 4.1)", () => {
  it("resolves server-only to the empty stub, so tests can import server modules", async () => {
    // The real package throws outside a React Server Components build.
    await expect(import("server-only")).resolves.toBeDefined();
  });
});
