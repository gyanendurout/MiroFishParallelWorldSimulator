import { afterEach, describe, expect, it, vi } from "vitest";

import { isProduction } from "./runtime";

afterEach(() => vi.unstubAllEnvs());

describe("isProduction", () => {
  it.each([
    ["production", true],
    ["development", false],
    ["test", false],
  ])("NODE_ENV=%s gives %s", (mode, expected) => {
    vi.stubEnv("NODE_ENV", mode);

    expect(isProduction()).toBe(expected);
  });
});
