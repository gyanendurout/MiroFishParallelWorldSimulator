import { describe, expect, it, vi } from "vitest";

vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));

import { revalidatePath } from "next/cache";

import { tryExampleAction } from "@/app/actions/examples";
import { advanceExample } from "@/app/actions/example-pipeline";
import { startExtractionAction } from "@/features/knowledge/actions";
import {
  createScenarioAction,
  deleteScenarioAction,
  loadExampleAction,
  loadExamplesAction,
  resetExampleAction,
  resetExamplesAction,
  updateScenarioAction,
} from "@/features/scenarios/actions";
import { exampleSeed } from "@/features/scenarios/examples";
import type { CreateScenarioBody } from "@/features/scenarios/schemas";
import { addTextSeedAction, addUrlSeedAction, deleteSeedAction } from "@/features/seeds/actions";
import { getRepositories } from "@/lib/db/repositories";
import { getJobDriver } from "@/lib/jobs/driver";
import { EXAMPLES } from "@/lib/templates";

import { holdJobs, setupApiDatabase, stubEnv } from "../helpers/api-db";
import { QUESTION, SEED_TEXT } from "../helpers/fixtures";

setupApiDatabase();
const FIRST = EXAMPLES[0]?.key ?? "";

async function created(): Promise<string> {
  const result = await createScenarioAction({ question: QUESTION, template: "launch_pricing" });
  if (!result.ok) throw new Error(result.error.message);
  return result.data.scenario.id;
}

describe("scenario, seed and knowledge actions (API.md §7.2)", () => {
  it("create, update and delete return the envelope and revalidate", async () => {
    const id = await created();
    expect(revalidatePath).toHaveBeenCalledWith("/");
    expect(
      await updateScenarioAction(id, { title: "Renamed", settings: { populationSize: undefined } }),
    ).toMatchObject({
      ok: true,
      data: { scenario: { title: "Renamed", settings: { populationSize: 80 } } },
    });
    expect(revalidatePath).toHaveBeenCalledWith(`/scenarios/${id}`);
    expect(await deleteScenarioAction(id)).toMatchObject({ ok: true, data: { deleted: { id } } });
  });

  it("validates input instead of throwing", async () => {
    const short = await createScenarioAction({
      question: "short",
      template: "custom",
    } as CreateScenarioBody);
    expect(short).toMatchObject({ ok: false, error: { code: "VALIDATION" } });
    expect(await updateScenarioAction("not-a-uuid", {})).toMatchObject({
      ok: false,
      error: { code: "VALIDATION" },
    });
    expect(await deleteSeedAction("nope")).toMatchObject({
      ok: false,
      error: { code: "VALIDATION" },
    });
  });

  it("adds and deletes seeds and starts extraction", async () => {
    const id = await created();
    const added = await addTextSeedAction(id, { text: SEED_TEXT });
    expect(added).toMatchObject({ ok: true, data: { seeds: [{ kind: "text" }] } });
    const blocked = await addUrlSeedAction(id, { url: "http://169.254.169.254/latest" });
    expect(blocked).toMatchObject({ ok: false, error: { details: { reason: "blocked_address" } } });
    const seedId = added.ok ? (added.data.seeds[0]?.id ?? "") : "";
    expect(await deleteSeedAction(seedId)).toMatchObject({ ok: true, data: { deleted: seedId } });
    holdJobs();
    expect(await startExtractionAction(id)).toEqual({ ok: true, data: { alreadyRunning: false } });
    expect(await startExtractionAction(id)).toEqual({ ok: true, data: { alreadyRunning: true } });
  });
});

describe("example actions (addendum G13, FR-EX-01…05)", () => {
  it("loads an example once with its settings, seeds and fixed seed", async () => {
    const def = EXAMPLES[0];
    if (!def) throw new Error("no examples");
    const first = await loadExampleAction(def.key);
    const again = await loadExampleAction(def.key);
    if (!first.ok || !again.ok) throw new Error("load failed");
    expect([first.data.created, again.data.created, again.data.scenarioId]).toEqual([
      true,
      false,
      first.data.scenarioId,
    ]);
    const repos = await getRepositories();
    expect(await repos.scenarios.findById(first.data.scenarioId)).toMatchObject({
      title: def.title,
      exampleKey: def.key,
      seed: exampleSeed(def.key),
      subjectHint: def.subject.name,
      settings: {
        segmentSource: "library",
        libraryShares: def.segmentMix,
        defaultPreset: def.preset,
      },
    });
    const seeds = await repos.seeds.listByScenario(first.data.scenarioId);
    expect(seeds.map((seed) => seed.title)).toEqual(def.seeds.map((seed) => seed.title));
    expect(await loadExampleAction("ex9-nope")).toMatchObject({
      ok: false,
      error: { details: { reason: "unknown_example" } },
    });
  });

  it("loads all examples idempotently, each with its own seed below 2^31 - 8", async () => {
    const all = await loadExamplesAction();
    const again = await loadExamplesAction();
    expect(all).toMatchObject({ ok: true, data: { created: EXAMPLES.length } });
    expect(again).toMatchObject({ ok: true, data: { created: 0 } });
    const seeds = EXAMPLES.map((def) => exampleSeed(def.key));
    expect(new Set(seeds).size).toBe(EXAMPLES.length);
    expect(seeds.every((seed) => seed >= 0 && seed < 2 ** 31 - 8)).toBe(true);
  });

  it("resets an example to a fresh row, refusing while its extraction runs", async () => {
    const loaded = await loadExampleAction(FIRST);
    if (!loaded.ok) throw new Error("load failed");
    const reset = await resetExampleAction(FIRST);
    expect(reset).toMatchObject({ ok: true, data: { created: true } });
    expect(reset.ok && reset.data.scenarioId).not.toBe(loaded.data.scenarioId);
    const repos = await getRepositories();
    if (!reset.ok) throw new Error("reset failed");
    await repos.scenarios.update(reset.data.scenarioId, { status: "ingesting" });
    expect(await resetExampleAction(FIRST)).toMatchObject({
      ok: false,
      error: { details: { reason: "jobs_active" } },
    });
    await repos.scenarios.update(reset.data.scenarioId, { status: "ready" });
    expect(await resetExamplesAction()).toMatchObject({ ok: true });
    expect((await repos.scenarios.findByExampleKey(FIRST))?.status).toBe("draft");
  });

  it("advances an example one stage at a time while jobs are held; a live provider needs confirmation", async () => {
    const enqueue = holdJobs();
    const first = await advanceExample(FIRST, {}, { waitMs: 0, graceMs: 0 });
    expect(first.stage).toBe("extracting");
    expect(enqueue).toHaveBeenCalledTimes(1);
    const repos = await getRepositories();
    await repos.scenarios.update(first.scenarioId, { status: "ready" });
    expect(await advanceExample(FIRST, {}, { waitMs: 0, graceMs: 0 })).toEqual({
      scenarioId: first.scenarioId,
      stage: "building_world",
    });
    expect(await repos.worlds.listByScenario(first.scenarioId)).toHaveLength(1);
    stubEnv({ AI_PROVIDER: "anthropic", ANTHROPIC_API_KEY: "sk-test-not-real" });
    expect(await tryExampleAction(FIRST)).toMatchObject({
      ok: false,
      error: { details: { reason: "live_cost_unconfirmed" } },
    });
  });

  it("tries an example end to end: extraction, a quick world and the baseline variant as a quick run group", async () => {
    // Extraction and the world build run for real; the run-start events are held so the suite does not simulate four groups.
    const driver = getJobDriver();
    const send = driver.enqueue.bind(driver);
    vi.spyOn(driver, "enqueue").mockImplementation(async (events) => {
      const list = Array.isArray(events) ? events : [events];
      const rest = list.filter((event) => event.name !== "run/start.requested");
      if (rest.length > 0) await send(rest);
    });
    const tried = await tryExampleAction(FIRST);
    expect(tried).toMatchObject({ ok: true, data: { stage: "running" } });
    const scenarioId = tried.ok ? tried.data.scenarioId : "";
    const repos = await getRepositories();
    const world = (await repos.worlds.listByScenario(scenarioId))[0];
    expect(world).toMatchObject({ status: "ready", targetSize: 40 });
    const groups = await repos.runGroups.listByScenario(scenarioId);
    expect(groups).toHaveLength(1);
    expect(groups[0]?.label).toBe(EXAMPLES[0]?.variants[0]?.label);
    expect(groups.every((group) => group.config.preset === "quick" && group.replicas === 1)).toBe(
      true,
    );
    expect(await tryExampleAction(FIRST)).toMatchObject({ ok: true, data: { stage: "running" } });
    expect(await repos.runGroups.listByScenario(scenarioId)).toHaveLength(groups.length);
    expect(groups.every((group) => group.status === "queued")).toBe(true);
  });

  it("a double click creates exactly one world and one baseline run group", async () => {
    const driver = getJobDriver();
    const send = driver.enqueue.bind(driver);
    vi.spyOn(driver, "enqueue").mockImplementation(async (events) => {
      const list = Array.isArray(events) ? events : [events];
      const rest = list.filter((event) => event.name !== "run/start.requested");
      if (rest.length > 0) await send(rest);
    });
    const [a, b] = await Promise.all([
      advanceExample(FIRST, {}, { waitMs: 60_000, graceMs: 0 }),
      advanceExample(FIRST, {}, { waitMs: 60_000, graceMs: 0 }),
    ]);
    const scenarioId = a.scenarioId;
    expect(b.stage).toBe("running");
    const repos = await getRepositories();
    expect(await repos.worlds.listByScenario(scenarioId)).toHaveLength(1);
    expect(await repos.runGroups.listByScenario(scenarioId)).toHaveLength(1);
  });
});
