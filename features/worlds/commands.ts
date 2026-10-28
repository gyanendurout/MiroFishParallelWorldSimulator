import "server-only";

import { randomInt } from "node:crypto";

import { getEnv } from "@/lib/config/env";
import {
  createOnce,
  getRepositories,
  requireRow,
  type NewWorldRecord,
  type Repositories,
  type ScenarioRecord,
  type WorldRecord,
} from "@/lib/db/repositories";
import { repairPopulationSpec } from "@/lib/engine";
import type { PopulationSpec } from "@/lib/engine/schemas";
import { toWorldDto, type WorldDto } from "@/lib/engine/schemas/dto";
import { eventIds, type JobEvent } from "@/lib/jobs/events";
import { enqueueFailure, enqueueOrFail } from "@/lib/jobs/enqueue";
import { RUN_PRESETS } from "@/lib/templates";
import { InvalidStateError, ValidationError, assertWithinLimit } from "@/lib/utils/errors";

import type { CreateWorldBody } from "./schemas";

const WORLD_SEED_LIMIT = 2 ** 31;
const LETTERS = 26;
const FIRST_LETTER_CODE = 65;
const SOURCE_OF = { seeds: "generated", library: "library", user: "user" } as const;
type WorldPlan = {
  readonly values: NewWorldRecord;
  readonly settings: ScenarioRecord["settings"] | null;
};

/** 0 -> A ... 25 -> Z, 26 -> AA. */
export function letterFor(index: number): string {
  const letter = String.fromCharCode(FIRST_LETTER_CODE + (index % LETTERS));
  return index < LETTERS ? letter : `${letterFor(Math.floor(index / LETTERS) - 1)}${letter}`;
}

function rootOf(world: WorldRecord, byId: ReadonlyMap<string, WorldRecord>): WorldRecord {
  const parent = world.parentWorldId ? byId.get(world.parentWorldId) : undefined;
  return parent ? rootOf(parent, byId) : world; // parents are always older worlds, so the walk ends
}

/** "World <letter> v<version>": a new lineage takes the next letter; a copy keeps its root's letter at max version + 1 (ADR-0025). */
export function worldNaming(
  worlds: readonly WorldRecord[],
  parent: WorldRecord | null,
): { readonly letter: string; readonly version: number } {
  const byId = new Map(worlds.map((world) => [world.id, world]));
  const roots = worlds
    .filter((world) => world.parentWorldId === null)
    .toSorted((a, b) => a.createdAt.getTime() - b.createdAt.getTime() || a.id.localeCompare(b.id));
  if (!parent) return { letter: letterFor(roots.length), version: 1 };
  const root = rootOf(parent, byId);
  const family = worlds.filter((world) => rootOf(world, byId).id === root.id);
  return {
    letter: letterFor(
      Math.max(
        0,
        roots.findIndex((world) => world.id === root.id),
      ),
    ),
    version: Math.max(...family.map((world) => world.version)) + 1,
  };
}

function specError(issues: readonly string[]): ValidationError {
  return new ValidationError("The edited spec can't be used.", {
    reason: "spec_invalid",
    repairLog: issues,
  });
}

function childSpec(parent: WorldRecord, input: CreateWorldBody): PopulationSpec | null {
  if (input.spec !== undefined) {
    const repair = repairPopulationSpec(input.spec, { source: "edited" });
    if (!repair.ok) throw specError(repair.issues);
    return repair.spec;
  }
  if (!input.reuseSpec) return null;
  if (!parent.spec) {
    throw new ValidationError("That world has no spec to reuse yet.", {
      reason: "no_spec_to_reuse",
    });
  }
  return parent.spec;
}

/** R10 overrides of the segment source become the scenario settings, which the build job reads (PD-19). */
function segmentOverrides(
  scenario: ScenarioRecord,
  input: CreateWorldBody,
): ScenarioRecord["settings"] | null {
  if (
    input.segmentSource === undefined &&
    input.libraryShares === undefined &&
    input.userSegments === undefined
  ) {
    return null;
  }
  return {
    ...scenario.settings,
    ...(input.segmentSource ? { segmentSource: input.segmentSource } : {}),
    ...(input.libraryShares ? { libraryShares: input.libraryShares } : {}),
    ...(input.userSegments ? { userSegments: input.userSegments } : {}),
  };
}

function chooseSeed(
  input: CreateWorldBody,
  scenario: ScenarioRecord,
  worlds: readonly WorldRecord[],
  parent: WorldRecord | null,
): number {
  if (input.seed !== undefined) return input.seed;
  if (parent && input.spec !== undefined) return parent.seed;
  return worlds.length === 0 ? scenario.seed : randomInt(0, WORLD_SEED_LIMIT);
}

async function planWorld(
  repos: Repositories,
  scenarioId: string,
  input: CreateWorldBody,
): Promise<WorldPlan> {
  const scenario = await requireRow(repos.scenarios.findById(scenarioId), "Scenario");
  if (scenario.status !== "ready") {
    throw new InvalidStateError(
      "Build the knowledge graph before creating a world.",
      "scenario_not_ready",
      scenario.status,
    );
  }
  const size =
    input.size ??
    (input.preset ? RUN_PRESETS[input.preset].size : scenario.settings.populationSize);
  assertWithinLimit("MAX_AGENTS", size, getEnv().MAX_AGENTS, "agents");
  const worlds = await repos.worlds.listByScenario(scenarioId);
  const parent = input.fromWorldId
    ? (worlds.find((world) => world.id === input.fromWorldId) ?? null)
    : null;
  if (input.fromWorldId && !parent) {
    throw new ValidationError("The source world is not part of this scenario.", {
      reason: "unknown_world",
    });
  }
  const spec = parent ? childSpec(parent, input) : null;
  const seed = chooseSeed(input, scenario, worlds, parent);
  const { letter, version } = worldNaming(worlds, parent);
  const specSource =
    input.spec !== undefined
      ? "edited"
      : spec && parent
        ? parent.specSource
        : SOURCE_OF[input.segmentSource ?? scenario.settings.segmentSource];
  return {
    settings: segmentOverrides(scenario, input),
    values: {
      scenarioId,
      name: `World ${letter} v${version} · seed ${seed}`,
      version,
      seed,
      targetSize: size,
      spec,
      specSource,
      parentWorldId: parent?.id ?? null,
      requestId: input.requestId ?? null,
    },
  };
}

export async function insertWorld(repos: Repositories, plan: WorldPlan): Promise<WorldRecord> {
  return repos.transaction(async (tx) => {
    const world = await tx.worlds.insert(plan.values);
    if (plan.settings) await tx.scenarios.update(world.scenarioId, { settings: plan.settings });
    await tx.jobEvents.appendStatus({
      scenarioId: world.scenarioId,
      refType: "world",
      refId: world.id,
      from: null,
      to: "queued",
    });
    return world;
  });
}

export function buildEvent(world: WorldRecord, attempt: number): JobEvent<"world/build.requested"> {
  return {
    name: "world/build.requested",
    id: eventIds.worldBuild(world.id, attempt),
    data: { scenarioId: world.scenarioId, worldId: world.id, reuseSpec: world.spec !== null },
  };
}

export async function markWorldFailed(repos: Repositories, world: WorldRecord): Promise<void> {
  await repos.transaction(async (tx) => {
    await tx.worlds.update(world.id, {
      status: "failed",
      error: enqueueFailure("The world build could not be started."),
    });
    await tx.jobEvents.appendStatus({
      scenarioId: world.scenarioId,
      refType: "world",
      refId: world.id,
      from: "queued",
      to: "failed",
      reason: "job_enqueue_failed",
    });
  });
}

/** R10 - createWorld (API.md section 7.2). */
export async function createWorld(
  scenarioId: string,
  input: CreateWorldBody,
): Promise<{ readonly world: WorldDto; readonly replayed?: true }> {
  const repos = await getRepositories();
  const { row, replayed } = await createOnce(
    input.requestId,
    (id) => repos.worlds.findByRequestId(id),
    async () => insertWorld(repos, await planWorld(repos, scenarioId, input)),
  );
  if (replayed) return { world: toWorldDto(row), replayed: true };
  await enqueueOrFail(buildEvent(row, 1), () => markWorldFailed(repos, row));
  return { world: toWorldDto(row) };
}

function assertNotBuilding(world: WorldRecord): void {
  if (world.status === "queued" || world.status === "building") {
    throw new InvalidStateError("Wait for the current build to finish.", "building", world.status);
  }
}

/** Checked inside the world's row lock, so a run group created meanwhile cannot slip past (R13). */
async function assertNoRunGroups(repos: Repositories, world: WorldRecord): Promise<void> {
  if ((await repos.runGroups.countByWorld(world.id)) > 0) {
    throw new InvalidStateError(
      "This world has run groups; edit its spec to create a new version.",
      "has_run_groups",
      world.status,
    );
  }
}

/** In-place rebuild (DM section 8.2 ready/failed to queued); the attempt counts every queued transition so far (PD-16). */
async function rebuildInPlace(
  repos: Repositories,
  worldId: string,
  spec: PopulationSpec | null,
  rejectRunGroups = false,
): Promise<{ readonly row: WorldRecord; readonly attempt: number }> {
  return repos.transaction(async (tx) => {
    const current = await requireRow(tx.worlds.lockForUpdate(worldId), "World");
    assertNotBuilding(current);
    if (rejectRunGroups) await assertNoRunGroups(tx, current);
    if (spec) await tx.worlds.update(worldId, { spec, specSource: "edited" });
    const row = await tx.worlds.transition(worldId, "queued", { error: null, progress: null });
    const attempt = await tx.jobEvents.countStatus({
      refType: "world",
      refId: worldId,
      to: "queued",
    });
    return { row, attempt };
  });
}

async function editedCopy(
  repos: Repositories,
  parent: WorldRecord,
  spec: PopulationSpec,
): Promise<WorldRecord> {
  const { letter, version } = worldNaming(
    await repos.worlds.listByScenario(parent.scenarioId),
    parent,
  );
  const row = await insertWorld(repos, {
    settings: null,
    values: {
      scenarioId: parent.scenarioId,
      name: `World ${letter} v${version} · seed ${parent.seed}`,
      version,
      seed: parent.seed,
      targetSize: parent.targetSize,
      spec,
      specSource: "edited",
      parentWorldId: parent.id,
      requestId: null,
    },
  });
  await enqueueOrFail(buildEvent(row, 1), () => markWorldFailed(repos, row));
  return row;
}

async function rebuildAndEnqueue(
  repos: Repositories,
  worldId: string,
  spec: PopulationSpec | null,
  rejectRunGroups = false,
): Promise<WorldRecord> {
  const { row, attempt } = await rebuildInPlace(repos, worldId, spec, rejectRunGroups);
  await enqueueOrFail(buildEvent(row, attempt), () => markWorldFailed(repos, row));
  return row;
}

/** R12 - repaired spec (ENGINE section 3.2): in place without run groups (202), else a new version with the same seed (201, FR-WLD-12). */
export async function updateWorldSpec(
  worldId: string,
  rawSpec: unknown,
): Promise<{ readonly world: WorldDto; readonly mode: "rebuilt_in_place" | "new_world" }> {
  const repos = await getRepositories();
  const world = await requireRow(repos.worlds.findById(worldId), "World");
  assertNotBuilding(world);
  const repair = repairPopulationSpec(rawSpec, { source: "edited" });
  if (!repair.ok) throw specError(repair.issues);
  if ((await repos.runGroups.countByWorld(worldId)) === 0) {
    return {
      world: toWorldDto(await rebuildAndEnqueue(repos, worldId, repair.spec)),
      mode: "rebuilt_in_place",
    };
  }
  return { world: toWorldDto(await editedCopy(repos, world, repair.spec)), mode: "new_world" };
}

/** R13 - failed worlds and ready worlds without run groups; the stored spec is reused when present. */
export async function rebuildWorld(worldId: string): Promise<{ readonly world: WorldDto }> {
  const repos = await getRepositories();
  const world = await requireRow(repos.worlds.findById(worldId), "World");
  assertNotBuilding(world);
  return { world: toWorldDto(await rebuildAndEnqueue(repos, worldId, null, true)) };
}
