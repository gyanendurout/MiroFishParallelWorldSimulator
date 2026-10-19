import { afterAll, afterEach, beforeEach, vi, type MockInstance } from "vitest";

import { clearEnvCache } from "@/lib/config/env";
import { closeDatabase } from "@/lib/db/client";
import { getJobDriver, type JobDriver } from "@/lib/jobs/driver";
import { InlineDriver } from "@/lib/jobs/drivers/inline";

export async function drainJobs(): Promise<void> {
  const driver = getJobDriver();
  if (driver instanceof InlineDriver) await driver.drain();
}

export function stubEnv(values: Readonly<Record<string, string>>): void {
  for (const [key, value] of Object.entries(values)) vi.stubEnv(key, value);
  clearEnvCache();
}

/**
 * Route-test lifecycle (TESTING.md section 4.2). Before each test: quiet logs (LOG_LEVEL=warn keeps
 * the per-request info line out of the output; tests/setup/env.ts pins the rest of the zero-setup
 * environment). After each test: restore env (so the default inline driver is used), drain inline
 * jobs, restore spies, and close the process-wide in-memory database ("each"), or keep one database
 * for a read-only fixture suite ("all", PD-21). One after-hook does it all because Vitest runs
 * after-hooks in reverse registration order.
 */
export function setupApiDatabase(scope: "each" | "all" = "each"): void {
  beforeEach(() => stubEnv({ LOG_LEVEL: "warn" }));
  afterEach(async () => {
    vi.unstubAllEnvs();
    clearEnvCache();
    await drainJobs();
    vi.restoreAllMocks();
    if (scope === "each") await closeDatabase();
  });
  if (scope === "all") afterAll(closeDatabase);
}

/** Records events without running them: the inline driver stays idle. Restored after each test. */
export function holdJobs(): MockInstance<JobDriver["enqueue"]> {
  return vi.spyOn(getJobDriver(), "enqueue").mockResolvedValue(undefined);
}
