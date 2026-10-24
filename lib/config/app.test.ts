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

describe("dev UI gallery switch (phase 4 plan PD-17)", () => {
  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it.each(["development", "test"])("enables /dev/ui when NODE_ENV is %s", async (nodeEnv) => {
    vi.stubEnv("NODE_ENV", nodeEnv);

    const { IS_DEV_UI_ENABLED } = await loadAppConfig();

    expect(IS_DEV_UI_ENABLED).toBe(true);
  });

  it("hides /dev/ui in production builds", async () => {
    vi.stubEnv("NODE_ENV", "production");
    vi.stubEnv("ENABLE_DEV_UI", undefined);

    const { IS_DEV_UI_ENABLED } = await loadAppConfig();

    expect(IS_DEV_UI_ENABLED).toBe(false);
  });

  it("serves /dev/ui from a production build only when ENABLE_DEV_UI=1 (e2e in CI)", async () => {
    vi.stubEnv("NODE_ENV", "production");
    vi.stubEnv("ENABLE_DEV_UI", "1");

    const { IS_DEV_UI_ENABLED } = await loadAppConfig();

    expect(IS_DEV_UI_ENABLED).toBe(true);
  });

  it.each(["0", "true", ""])("ignores ENABLE_DEV_UI=%s in production", async (value) => {
    vi.stubEnv("NODE_ENV", "production");
    vi.stubEnv("ENABLE_DEV_UI", value);

    const { IS_DEV_UI_ENABLED } = await loadAppConfig();

    expect(IS_DEV_UI_ENABLED).toBe(false);
  });
});
