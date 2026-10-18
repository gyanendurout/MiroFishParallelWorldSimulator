import { afterEach, describe, expect, it, vi } from "vitest";

async function loadAppConfig() {
  vi.resetModules();
  return import("./app");
}

describe("app identity", () => {
  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it("defaults to the product name and short code", async () => {
    vi.stubEnv("NEXT_PUBLIC_APP_NAME", undefined);

    const { APP_NAME, APP_SHORT, DEFAULT_APP_NAME } = await loadAppConfig();

    expect(APP_NAME).toBe(DEFAULT_APP_NAME);
    expect(DEFAULT_APP_NAME).toBe("Parallel World Simulator");
    expect(APP_SHORT).toBe("PWS");
  });

  it("uses NEXT_PUBLIC_APP_NAME when set, trimmed", async () => {
    vi.stubEnv("NEXT_PUBLIC_APP_NAME", "  Acme Worlds  ");

    const { APP_NAME } = await loadAppConfig();

    expect(APP_NAME).toBe("Acme Worlds");
  });

  it("ignores a blank NEXT_PUBLIC_APP_NAME", async () => {
    vi.stubEnv("NEXT_PUBLIC_APP_NAME", "   ");

    const { APP_NAME, DEFAULT_APP_NAME } = await loadAppConfig();

    expect(APP_NAME).toBe(DEFAULT_APP_NAME);
  });
});
