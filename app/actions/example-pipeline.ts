import "server-only";

import { startExtraction } from "@/features/knowledge/commands";
import { createExampleRunGroup } from "@/features/runs/commands";
import { tryExample, type TryExampleResult } from "@/features/scenarios/examples";
import { createWorld } from "@/features/worlds/commands";
import { getRepositories, type Repositories, type WorldRecord } from "@/lib/db/repositories";
import { exampleRunGroups } from "@/lib/engine";
import { ConflictError } from "@/lib/utils/errors";

/** The whole pipeline of a mock example takes seconds; a live one can outlast a request, so the action returns its stage. */
export const EXAMPLE_WAIT_MS = 240_000;
const POLL_MS = 250;
const sleep = (ms: number): Promise<void> => new Promise((resolve) => setTimeout(resolve, ms));

type Deps = { readonly waitMs: number };
type Stage = TryExampleResult["stage"];

/** Polls `read` until it returns a value or the deadline passes (jobs run in this process inline, elsewhere under Inngest). */
async function waitFor<T>(read: () => Promise<T | null>, deadline: number): Promise<T | null> {
  for (;;) {
    const value = await read();
    if (value !== null || Date.now() >= deadline) return value;
    await sleep(POLL_MS);
  }
}

async function readyScenario(repos: Repositories, id: string, deadline: number): Promise<boolean> {
  const scenario = await waitFor(async () => {
    const row = await repos.scenarios.findById(id);
    if (row?.status === "failed") {
      throw new ConflictError(
        "The example's knowledge extraction failed.",
        "example_extraction_failed",
      );
    }
    return row?.status === "ready" ? row : null;
  }, deadline);
  return scenario !== null;
}

async function readyWorld(
  repos: Repositories,
  scenarioId: string,
  deadline: number,
): Promise<WorldRecord | null> {
  const worlds = await repos.worlds.listByScenario(scenarioId);
  const existing = worlds.find((world) => world.status !== "failed");
  const id = existing?.id ?? (await createWorld(scenarioId, { preset: "quick" })).world.id;
  return waitFor(async () => {
    const row = await repos.worlds.findById(id);
    if (row?.status === "failed") {
      throw new ConflictError("The example's world could not be built.", "example_world_failed");
    }
    return row?.status === "ready" ? row : null;
  }, deadline);
}

/**
 * FR-EX-03 / addendum G13 `tryExample(id)`: load the example, extract its knowledge, build a `quick` world and start one
 * `quick` run group per variant (`exampleRunGroups`). Each stage is skipped when it is already done, so calling again
 * resumes where a slow (live) pipeline stopped; the result names the stage reached when the wait budget ran out.
 * A live provider still requires `confirmLiveCost`.
 */
export async function advanceExample(
  key: string,
  options: { readonly confirmLiveCost?: boolean },
  deps: Deps = { waitMs: EXAMPLE_WAIT_MS },
): Promise<TryExampleResult> {
  const started = await tryExample(key, options, startExtraction);
  const { scenarioId } = started;
  const repos = await getRepositories();
  const deadline = Date.now() + deps.waitMs;
  const stage = (value: Stage): TryExampleResult => ({ scenarioId, stage: value });
  if (!(await readyScenario(repos, scenarioId, deadline))) return stage("extracting");
  const world = await readyWorld(repos, scenarioId, deadline);
  if (!world?.spec) return stage("building_world");
  if ((await repos.runGroups.listByScenario(scenarioId)).length === 0) {
    for (const draft of exampleRunGroups(key, world.spec)) {
      await createExampleRunGroup(world.id, draft);
    }
  }
  return stage("running");
}
