import "server-only";

import { createHash } from "node:crypto";

import { after } from "next/server";

import { startExtraction } from "@/features/knowledge/commands";
import { createExampleRunGroup } from "@/features/runs/commands";
import { tryExample, type TryExampleResult } from "@/features/scenarios/examples";
import { createWorld } from "@/features/worlds/commands";
import { getRepositories, type Repositories, type WorldRecord } from "@/lib/db/repositories";
import { exampleRunGroups } from "@/lib/engine";
import { API_LIMITS } from "@/lib/config/limits";
import { ConflictError } from "@/lib/utils/errors";
import { createLogger } from "@/lib/utils/logger";

const log = createLogger("examples");

const POLL_MS = 250;
/** Deterministic UUID (version 5 layout) from the scenario and a purpose, so a double click replays instead of duplicating (R10/R14 `requestId`). */
export function exampleRequestId(scenarioId: string, purpose: string): string {
  const bytes = createHash("sha1").update(`pws-example:${scenarioId}:${purpose}`).digest();
  bytes[6] = (bytes[6]! & 0x0f) | 0x50;
  bytes[8] = (bytes[8]! & 0x3f) | 0x80;
  const hex = bytes.subarray(0, 16).toString("hex");
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
}
const sleep = (ms: number): Promise<void> => new Promise((resolve) => setTimeout(resolve, ms));

type Deps = { readonly waitMs: number; readonly graceMs: number };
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
  const id = existing?.id ?? (await createWorld(scenarioId, {
        preset: "quick",
        requestId: exampleRequestId(scenarioId, "world"),
      })).world.id;
  return waitFor(async () => {
    const row = await repos.worlds.findById(id);
    if (row?.status === "failed") {
      throw new ConflictError("The example's world could not be built.", "example_world_failed");
    }
    return row?.status === "ready" ? row : null;
  }, deadline);
}

/** The stages after extraction starts: wait for it, build the world, start the run groups. */
async function continueExample(
  key: string,
  scenarioId: string,
  deps: Deps,
): Promise<TryExampleResult> {
  const repos = await getRepositories();
  const deadline = Date.now() + deps.waitMs;
  const stage = (value: Stage): TryExampleResult => ({ scenarioId, stage: value });
  if (!(await readyScenario(repos, scenarioId, deadline))) return stage("extracting");
  await sleep(deps.graceMs);
  const world = await readyWorld(repos, scenarioId, deadline);
  if (!world?.spec) return stage("building_world");
  if ((await repos.runGroups.listByScenario(scenarioId)).length === 0) {
    const [baseline] = exampleRunGroups(key, world.spec);
    if (baseline) await createExampleRunGroup(world.id, baseline, exampleRequestId(scenarioId, "baseline"));
  }
  return stage("running");
}

/** Runs `task` after the response is sent (Next.js `after()`); false outside a request scope, where the caller waits instead. */
function scheduleAfterResponse(task: () => Promise<unknown>): boolean {
  try {
    after(() =>
      task().catch((error: unknown) => log.error("example.pipeline_failed", { err: error })),
    );
    return true;
  } catch (error) {
    log.warn("example.after_unavailable", { err: error });
    return false;
  }
}

/**
 * FR-EX-03 / addendum G13 `tryExample(id)`: load the example and start its extraction, then (after the response, so
 * the browser reaches the hub at once) build a `quick` world and start the
 * baseline variant as a `quick` run group (`exampleRunGroups`; one group keeps the zero-setup inline worker responsive,
 * the other variants are added from the run page). Each stage is skipped when it is already done, so calling again resumes a pipeline that
 * stopped. Outside a request scope (tests, scripts) the stages run before returning and the result names the stage
 * reached. A live provider still requires `confirmLiveCost`.
 */
export async function advanceExample(
  key: string,
  options: { readonly confirmLiveCost?: boolean },
  deps: Deps = { waitMs: API_LIMITS.EXAMPLE_WAIT_MS, graceMs: API_LIMITS.EXAMPLE_GRACE_MS },
): Promise<TryExampleResult> {
  const started = await tryExample(key, options, startExtraction);
  const { scenarioId } = started;
  if (scheduleAfterResponse(() => continueExample(key, scenarioId, deps))) return started;
  return continueExample(key, scenarioId, deps);
}
