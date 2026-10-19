import { describe, expect, it, vi } from "vitest";

vi.mock("@/lib/db/client", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/db/client")>()),
  getDb: () => Promise.reject(new Error("connect ECONNREFUSED 10.0.0.5:6543")),
  getDatabase: () => Promise.reject(new Error("connect ECONNREFUSED 10.0.0.5:6543")),
}));

import { GET } from "@/app/api/health/route";

import { call, errorOf } from "../helpers/route";

describe("GET /api/health with the database unreachable (FR-SET-02)", () => {
  it("returns 503 UPSTREAM_DB with db down and no connection details", async () => {
    const stderr = vi.spyOn(console, "error").mockImplementation(() => undefined);

    const error = errorOf(await call(GET, "/api/health"), 503, "UPSTREAM_DB");

    expect(error).toMatchObject({
      message: "The database is unreachable.",
      details: {
        status: "down",
        db: { status: "down", latencyMs: null },
        ai: { status: "ok", provider: "mock" },
      },
    });
    expect(JSON.stringify(error)).not.toMatch(/6543|10\.0\.0\.5|ECONNREFUSED/);
    // Operators get the cause in the server log (warn), never in the response.
    expect(stderr).toHaveBeenCalled();
  });
});
