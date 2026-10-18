import { afterEach, describe, expect, it, vi } from "vitest";

import { clearEnvCache } from "@/lib/config/env";

import { getJobDriver, resetJobDriver } from "./driver";
import { InlineDriver } from "./drivers/inline";
import { InngestDriver } from "./drivers/inngest";

describe("the process-wide job driver (ARCHITECTURE.md section 7.5)", () => {
  afterEach(() => {
    resetJobDriver();
    vi.unstubAllEnvs();
    clearEnvCache();
  });

  it("is the inline driver for JOB_DRIVER=inline and is shared by every caller", () => {
    const driver = getJobDriver();

    expect(driver).toBeInstanceOf(InlineDriver);
    expect(getJobDriver()).toBe(driver);
  });

  it("is the Inngest driver for JOB_DRIVER=inngest once the cached driver is reset", () => {
    const inline = getJobDriver();
    resetJobDriver();
    vi.stubEnv("JOB_DRIVER", "inngest");
    clearEnvCache();

    const driver = getJobDriver();

    expect(driver).toBeInstanceOf(InngestDriver);
    expect(driver).not.toBe(inline);
  });
});
