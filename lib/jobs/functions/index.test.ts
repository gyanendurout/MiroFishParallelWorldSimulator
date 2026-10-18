import { describe, expect, it } from "vitest";

import { progressFor } from "../progress";
import { createJobEngine, functions, jobDefinitions, jobRuntime } from "./index";

describe("the job registry (DESIGN.md section 3.1)", () => {
  it("ships empty until the engine lands, with the production progress reporter", async () => {
    expect(jobDefinitions).toEqual([]);
    expect(functions).toEqual([]);
    expect(jobRuntime).toMatchObject({ definitions: jobDefinitions, createProgress: progressFor });
    await expect(createJobEngine()).resolves.toBeUndefined();
  });
});
