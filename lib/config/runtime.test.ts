import { afterEach, describe, expect, it, vi } from "vitest";

import { nodeEnv, vercelEnv } from "./runtime";

afterEach(() => vi.unstubAllEnvs());

describe("nodeEnv", () => {
  it.each(["production", "development", "test"])("returns NODE_ENV=%s", (mode) => {
    vi.stubEnv("NODE_ENV", mode);

    expect(nodeEnv()).toBe(mode);
  });

  it("treats an unset NODE_ENV as development", () => {
    vi.stubEnv("NODE_ENV", undefined);

    expect(nodeEnv()).toBe("development");
  });
});

describe("vercelEnv", () => {
  it.each(["production", "preview", "development"])("returns VERCEL_ENV=%s", (environment) => {
    vi.stubEnv("VERCEL_ENV", environment);

    expect(vercelEnv()).toBe(environment);
  });

  it.each([undefined, "", "  "])("is undefined off Vercel (VERCEL_ENV=%o)", (value) => {
    vi.stubEnv("VERCEL_ENV", value);

    expect(vercelEnv()).toBeUndefined();
  });
});
