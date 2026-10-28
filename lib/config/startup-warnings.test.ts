import { afterEach, describe, expect, it, vi } from "vitest";

import { clearEnvCache } from "./env";
import { warnAboutStartupConfig } from "./startup-warnings";

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllEnvs();
  clearEnvCache();
});

function stderrLines(): () => string[] {
  const spy = vi.spyOn(console, "error").mockImplementation(() => undefined);
  const warn = vi.spyOn(console, "warn").mockImplementation(() => undefined);
  return () => [...spy.mock.calls, ...warn.mock.calls].map(([line]) => String(line));
}

describe("warnAboutStartupConfig (ARCHITECTURE.md section 9.4)", () => {
  it("warns once when LOG_PROMPTS is on in production, without leaking anything else", () => {
    vi.stubEnv("NODE_ENV", "production");
    vi.stubEnv("LOG_PROMPTS", "true");
    clearEnvCache();
    const lines = stderrLines();

    expect(warnAboutStartupConfig()).toBe(true);
    expect(lines()).toHaveLength(1);
    expect(lines()[0]).toContain("config.log_prompts_enabled");
  });

  it.each([
    ["production with LOG_PROMPTS off", "production", "false"],
    ["development with LOG_PROMPTS on", "development", "true"],
  ])("stays quiet in %s", (_label, nodeEnv, logPrompts) => {
    vi.stubEnv("NODE_ENV", nodeEnv);
    vi.stubEnv("LOG_PROMPTS", logPrompts);
    clearEnvCache();
    const lines = stderrLines();

    expect(warnAboutStartupConfig()).toBe(false);
    expect(lines()).toEqual([]);
  });
});
