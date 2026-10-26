import { afterAll, describe, expect, it } from "vitest";

import { closeDatabase } from "@/lib/db/client";

import { progressFor } from "../progress";
import { createJobEngine, functions, jobDefinitions, jobRuntime } from "./index";

describe("the job registry (DESIGN.md section 3.1)", () => {
  afterAll(() => closeDatabase());

  it("registers the six definitions in API §6.2 order, each with its Inngest adapter", () => {
    expect(jobDefinitions.map((d) => d.id)).toEqual([
      "extract-knowledge",
      "build-world",
      "start-run-group",
      "run-simulation",
      "generate-report",
      "run-panel",
    ]);
    expect(functions).toHaveLength(jobDefinitions.length);
    expect(jobRuntime).toMatchObject({
      definitions: jobDefinitions,
      createEngine: createJobEngine,
      createProgress: progressFor,
    });
  });

  it("builds a job engine on the process-wide database: a lazy driver and a fresh AI client for every step", async () => {
    const engine = await createJobEngine();
    const step = engine.forStep(AbortSignal.timeout(60_000), () => undefined);
    const other = engine.forStep(AbortSignal.timeout(60_000), () => undefined);
    expect([
      typeof engine.ctx.repos.runs.findById,
      engine.ctx.ai.provider,
      typeof engine.driver,
      step.ai === engine.ctx.ai,
      step.ai === other.ai,
      step.signal.aborted,
    ]).toEqual(["function", "mock", "function", false, false, false]);
  });
});
