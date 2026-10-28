import { describe, expect, it, vi } from "vitest";

import { loadExample, resetExample } from "@/features/scenarios/examples";
import { getRepositories } from "@/lib/db/repositories";
import * as engine from "@/lib/engine";
import { EXAMPLES } from "@/lib/templates";

import { setupApiDatabase } from "../helpers/api-db";

setupApiDatabase();
const KEY = EXAMPLES[0]?.key ?? "";

describe("resetExample is atomic", () => {
  it("replaces the example with a fresh scenario in one step", async () => {
    const first = await loadExample(KEY);
    const reset = await resetExample(KEY);
    expect(reset.created).toBe(true);
    expect(reset.scenario.id).not.toBe(first.scenario.id);
    const repos = await getRepositories();
    expect(await repos.scenarios.findById(first.scenario.id)).toBeNull();
    expect((await repos.seeds.listByScenario(reset.scenario.id)).length).toBeGreaterThan(0);
  });

  it("keeps the existing example when preparing the new one fails", async () => {
    const first = await loadExample(KEY);
    vi.spyOn(engine, "prepareSeed").mockRejectedValue(new Error("boom"));
    await expect(resetExample(KEY)).rejects.toThrow("boom");
    expect((await (await getRepositories()).scenarios.findById(first.scenario.id))?.id).toBe(
      first.scenario.id,
    );
  });

  it("refuses while a job runs and keeps the example", async () => {
    const first = await loadExample(KEY);
    const repos = await getRepositories();
    await repos.scenarios.transition(first.scenario.id, "ingesting");
    await expect(resetExample(KEY)).rejects.toMatchObject({ details: { reason: "jobs_active" } });
    expect((await repos.scenarios.findById(first.scenario.id))?.status).toBe("ingesting");
  });
});
