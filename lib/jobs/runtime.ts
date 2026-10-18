import { getEnv } from "@/lib/config/env";

import type { JobDriver } from "./driver";
import { InlineDriver } from "./drivers/inline";
import { InngestDriver } from "./drivers/inngest";
import { jobRuntime } from "./functions";
import { inngest } from "./inngest";

// Cached on globalThis like the database handle: the inline queue must be shared by every request.
const DRIVER_KEY = Symbol.for("pws.jobDriver");
type DriverGlobal = typeof globalThis & { [DRIVER_KEY]?: JobDriver };
const store = globalThis as DriverGlobal;

/** The process-wide job driver for JOB_DRIVER (ARCHITECTURE.md section 7.5). */
export function getJobDriver(): JobDriver {
  store[DRIVER_KEY] ??=
    getEnv().JOB_DRIVER === "inngest" ? new InngestDriver(inngest) : new InlineDriver(jobRuntime);
  return store[DRIVER_KEY];
}

/** Forgets the cached driver (tests). */
export function resetJobDriver(): void {
  delete store[DRIVER_KEY];
}
