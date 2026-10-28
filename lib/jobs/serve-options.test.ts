import { afterEach, describe, expect, it, vi } from "vitest";

import { inngestServeOptions } from "./serve-options";

describe("inngestServeOptions (Phase 5 L3)", () => {
  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it("always refuses unauthenticated sync (PUT without a valid signature)", () => {
    vi.stubEnv("VERCEL_ENV", undefined);
    expect(inngestServeOptions().enableUnauthedSync).toBe(false);
  });

  it("pins the serve origin to the production host on Vercel production", () => {
    vi.stubEnv("VERCEL_ENV", "production");
    vi.stubEnv("VERCEL_PROJECT_PRODUCTION_URL", "pws.example.com");
    expect(inngestServeOptions().serveOrigin).toBe("https://pws.example.com");
  });

  it("leaves the origin to the SDK outside production or when the host is unset", () => {
    vi.stubEnv("VERCEL_ENV", "preview");
    vi.stubEnv("VERCEL_PROJECT_PRODUCTION_URL", "pws.example.com");
    expect(inngestServeOptions().serveOrigin).toBeUndefined();
    vi.stubEnv("VERCEL_ENV", "production");
    vi.stubEnv("VERCEL_PROJECT_PRODUCTION_URL", "");
    expect(inngestServeOptions().serveOrigin).toBeUndefined();
  });
});
