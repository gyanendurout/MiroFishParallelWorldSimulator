import { afterEach, describe, expect, it, vi } from "vitest";

import { GET } from "@/app/api/health/route";
import { clearEnvCache } from "@/lib/config/env";
import { APP_VERSION } from "@/lib/config/version";

// connection() needs a Next.js request scope and throws outside one, so the route test stubs it.
vi.mock("next/server", () => ({ connection: () => Promise.resolve() }));

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllEnvs();
  clearEnvCache();
});

describe("GET /api/health", () => {
  it("reports the drivers and version in the success envelope", async () => {
    // Arrange
    clearEnvCache();

    // Act
    const response = await GET();

    // Assert
    expect(response.status).toBe(200);
    expect(response.headers.get("cache-control")).toBe("no-store");
    expect(await response.json()).toStrictEqual({
      ok: true,
      data: { db: "pglite", jobs: "inline", provider: "mock", version: APP_VERSION },
    });
  });

  it("answers 503 INTERNAL and logs the cause when the configuration is invalid", async () => {
    // Arrange
    vi.stubEnv("JOB_DRIVER", "celery");
    clearEnvCache();
    const stderr = vi.spyOn(console, "error").mockImplementation(() => undefined);

    // Act
    const response = await GET();

    // Assert
    expect(response.status).toBe(503);
    expect(response.headers.get("cache-control")).toBe("no-store");
    expect(await response.json()).toStrictEqual({
      ok: false,
      error: { code: "INTERNAL", message: expect.any(String) },
    });
    expect(stderr).toHaveBeenCalledTimes(1);
    expect(JSON.parse(String(stderr.mock.calls[0]?.[0]))).toMatchObject({
      level: "error",
      scope: "api/health",
      err: { name: "EnvValidationError", message: expect.stringContaining("JOB_DRIVER") },
    });
  });
});
