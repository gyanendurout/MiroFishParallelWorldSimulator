import { describe, expect, it } from "vitest";

import { DELETE, GET, PATCH } from "@/app/api/scenarios/[id]/route";
import { POST } from "@/app/api/scenarios/route";
import { getRepositories } from "@/lib/db/repositories";
import type { ScenarioDto, SeedDto } from "@/lib/engine/schemas/dto";

import { setupApiDatabase } from "../helpers/api-db";
import { call, dataOf, errorOf } from "../helpers/route";

setupApiDatabase();
const QUESTION = "How will value seekers react to a $219 foam paddle launch?";
const UNKNOWN = "0192f1c4-0000-7000-8000-000000000999";

async function scenarioWithSeed(): Promise<string> {
  const res = await call(POST, "/api/scenarios", {
    json: { question: QUESTION, template: "launch_pricing" },
  });
  const { scenario } = dataOf<{ scenario: ScenarioDto }>(res, 201);
  const text = "Kestrel Apex launches at $219. ".repeat(40);
  await (
    await getRepositories()
  ).seeds.insert({ scenarioId: scenario.id, kind: "text", title: "Facts", contentText: text });
  return scenario.id;
}
const at = (id: string) => ({ params: { id } });
const patch = (id: string, json: unknown) => call(PATCH, "", { ...at(id), method: "PATCH", json });
const remove = (id: string) => call(DELETE, "", { ...at(id), method: "DELETE" });

describe("GET /api/scenarios/:id (R3)", () => {
  it("returns the hub without seed text and answers If-None-Match with 304", async () => {
    const id = await scenarioWithSeed();
    const first = await call(GET, `/api/scenarios/${id}`, at(id));
    const hub = dataOf<{ scenario: ScenarioDto; seeds: SeedDto[]; worlds: unknown[] }>(first);
    expect([hub.scenario.counts.seeds, hub.seeds.length, hub.worlds.length]).toEqual([1, 1, 0]);
    expect(first.text).not.toContain("contentText");
    const etag = first.headers.get("etag") ?? "";
    expect(etag).toMatch(/^W\/"\d+-\d+-0"$/);
    const again = await call(GET, `/api/scenarios/${id}`, {
      ...at(id),
      headers: { "if-none-match": etag },
    });
    expect([again.status, again.text]).toEqual([304, ""]);
  });

  it("is 404 for an unknown id and 400 for a malformed one", async () => {
    errorOf(await call(GET, "/api/scenarios/x", at(UNKNOWN)), 404, "NOT_FOUND");
    errorOf(await call(GET, "/api/scenarios/x", at("not-a-uuid")), 400, "VALIDATION");
  });
});

describe("PATCH /api/scenarios/:id (R4)", () => {
  it("edits fields and merges settings at the top level", async () => {
    const id = await scenarioWithSeed();
    const res = await patch(id, { title: "Renamed", settings: { populationSize: 120 } });
    expect(dataOf<{ scenario: ScenarioDto }>(res).scenario).toMatchObject({
      title: "Renamed",
      settings: { populationSize: 120, defaultReportTemplate: "launch_pricing_memo" },
    });
    const again = await patch(id, { settings: { defaultPreset: "quick" } });
    expect(dataOf<{ scenario: ScenarioDto }>(again).scenario.settings).toMatchObject({
      populationSize: 120,
      defaultPreset: "quick",
    });
  });

  it("clears nullable fields and rejects unknown keys", async () => {
    const id = await scenarioWithSeed();
    dataOf(await patch(id, { description: "Context" }));
    const cleared = await patch(id, { description: null });
    expect(dataOf<{ scenario: ScenarioDto }>(cleared).scenario.description).toBeNull();
    errorOf(await patch(id, { status: "ready" }), 400, "VALIDATION");
    errorOf(await patch(id, { settings: { nope: true } }), 400, "VALIDATION");
    errorOf(await patch(UNKNOWN, { title: "x" }), 404, "NOT_FOUND");
  });

  it("locks question and template once a world exists", async () => {
    const id = await scenarioWithSeed();
    dataOf(await patch(id, { template: "custom" }));
    await (
      await getRepositories()
    ).worlds.insert({
      scenarioId: id,
      name: "World A v1 · seed 1",
      seed: 1,
      targetSize: 20,
      specSource: "generated",
    });
    const error = errorOf(await patch(id, { template: "launch_pricing" }), 409, "CONFLICT");
    expect(error.details).toMatchObject({ reason: "locked_after_world" });
    dataOf(await patch(id, { title: "Still editable" }));
  });
});

describe("DELETE /api/scenarios/:id (R5)", () => {
  it("deletes with row counts, then 404s", async () => {
    const id = await scenarioWithSeed();
    const { deleted } = dataOf<{ deleted: { id: string; rows: Record<string, number> } }>(
      await remove(id),
    );
    expect(deleted).toMatchObject({ id, rows: { seed_documents: 1, worlds: 0, job_events: 1 } });
    errorOf(await remove(id), 404, "NOT_FOUND");
  });

  it("refuses while extraction or a world build is active", async () => {
    const id = await scenarioWithSeed();
    const repos = await getRepositories();
    await repos.scenarios.update(id, { status: "ingesting" });
    expect(errorOf(await remove(id), 409, "CONFLICT").details).toMatchObject({
      reason: "jobs_active",
    });
    await repos.scenarios.update(id, { status: "ready" });
    const world = await repos.worlds.insert({
      scenarioId: id,
      name: "World A v1 · seed 1",
      seed: 1,
      targetSize: 20,
      specSource: "generated",
    });
    await repos.worlds.update(world.id, { status: "building" });
    errorOf(await remove(id), 409, "CONFLICT");
  });
});
