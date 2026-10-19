import { vi } from "vitest";

import type { JobDefinition, JobRuntime } from "@/lib/jobs/driver";
import { createProgressReporter } from "@/lib/jobs/progress";
import type { Database } from "@/lib/db/client";

/** A JSON line from the logger; other writers to stderr (the Inngest SDK) are not ours to read. */
function loggerLine(line: unknown): Record<string, unknown>[] {
  try {
    return [JSON.parse(String(line)) as Record<string, unknown>];
  } catch {
    return [];
  }
}

/** Silences stderr and returns a reader of the JSON lines the logger wrote there (warn and error). */
export function captureStderr(): () => Record<string, unknown>[] {
  const stderr = vi.spyOn(console, "error").mockImplementation(() => undefined);
  return () => stderr.mock.calls.flatMap(([line]) => loggerLine(line));
}

/** A three-step job on the extraction trigger, the canonical fixture of the driver tests. */
export function threeStepJob(
  calls: string[],
  overrides: Partial<JobDefinition<"scenario/extract.requested">> = {},
): JobDefinition<"scenario/extract.requested"> {
  const names = ["chunk", "extract-batch-01", "finalize"];
  return {
    id: "extract-knowledge",
    trigger: "scenario/extract.requested",
    retries: 3,
    concurrency: [{ limit: 1, key: "event.data.scenarioId" }],
    subject: (data) => ({ kind: "scenario", id: data.scenarioId }),
    handler: async ({ step, progress }) => {
      for (const [i, name] of names.entries()) {
        await step.runStep(name, async () => {
          calls.push(name);
          await progress.update({ phase: name, done: i + 1, total: names.length });
          return { ok: true, step: i + 1 };
        });
      }
      return { status: "completed" };
    },
    onFailure: async ({ error }) => {
      calls.push(`onFailure:${error.message}`);
    },
    ...overrides,
  };
}

export function dbRuntime(db: Database, definitions: JobRuntime["definitions"]): JobRuntime {
  return {
    definitions,
    createEngine: async () => undefined,
    createProgress: (subject) =>
      createProgressReporter({ getDb: async () => db, subject, logLevel: "info" }),
  };
}
