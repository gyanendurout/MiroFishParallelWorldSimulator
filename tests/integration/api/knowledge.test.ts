import { describe, expect, it, vi } from "vitest";

import { POST as extract } from "@/app/api/scenarios/[id]/extract/route";
import { GET as graph } from "@/app/api/scenarios/[id]/graph/route";
import { GET as hub } from "@/app/api/scenarios/[id]/route";
import { getRepositories } from "@/lib/db/repositories";
import { getJobDriver } from "@/lib/jobs/driver";

import { testSpec } from "../../helpers/spec-fixture";
import { holdJobs, setupApiDatabase } from "../helpers/api-db";
import { createScenario, readyScenario, runExtraction } from "../helpers/fixtures";
import { call, dataOf, errorOf } from "../helpers/route";

setupApiDatabase();
type Node = { id: string; name: string; type: string; salience: number; isSubject: boolean };
type Graph = {
  nodes: Node[];
  links: { source: string; target: string }[];
  facts: unknown[];
  stale: boolean;
  truncated: boolean;
};
const post = (id: string) => call(extract, "", { params: { id }, method: "POST" });
const UNKNOWN = "0192f1c4-0000-7000-8000-000000000999";

describe("POST /api/scenarios/:id/extract (R8)", () => {
  it("moves to ingesting, emits extract:<id>:1 once and answers repeats with alreadyRunning", async () => {
    const id = await createScenario();
    const enqueue = holdJobs();
    expect(dataOf(await post(id), 202)).toEqual({
      scenario: { id, status: "ingesting" },
      alreadyRunning: false,
    });
    expect(dataOf(await post(id), 202)).toEqual({
      scenario: { id, status: "ingesting" },
      alreadyRunning: true,
    });
    expect(enqueue).toHaveBeenCalledTimes(1);
    expect(enqueue).toHaveBeenCalledWith({
      name: "scenario/extract.requested",
      id: `extract:${id}:1`,
      data: { scenarioId: id },
    });
    const body = dataOf<{ scenario: { status: string; progress: { phase: string } } }>(
      await call(hub, "", { params: { id } }),
    );
    expect([body.scenario.status, body.scenario.progress.phase]).toEqual(["ingesting", "chunk"]);
  });

  it("runs to ready (zero seeds allowed) and numbers re-extractions", async () => {
    const id = await createScenario();
    const first = holdJobs();
    dataOf(await post(id), 202);
    first.mockRestore();
    await runExtraction(id);
    const ready = dataOf<{ scenario: { status: string } }>(await call(hub, "", { params: { id } }));
    expect(ready.scenario.status).toBe("ready");
    const enqueue = holdJobs();
    dataOf(await post(id), 202);
    expect(enqueue).toHaveBeenCalledWith(expect.objectContaining({ id: `extract:${id}:2` }));
  });

  it("answers 503 job_enqueue_failed and marks the scenario failed when the queue is down", async () => {
    const id = await createScenario();
    vi.spyOn(getJobDriver(), "enqueue").mockRejectedValue(new Error("inngest unreachable"));
    const error = errorOf(await post(id), 503, "INTERNAL");
    expect(error.details).toEqual({ reason: "job_enqueue_failed" });
    expect(JSON.stringify(error)).not.toContain("inngest unreachable");
    expect(await (await getRepositories()).scenarios.findById(id)).toMatchObject({
      status: "failed",
      error: { code: "job_enqueue_failed" },
    });
  });

  it("is 404 for an unknown scenario", async () => {
    errorOf(await post(UNKNOWN), 404, "NOT_FOUND");
  });
});

describe("GET /api/scenarios/:id/graph (R9)", () => {
  it("is 409 not_extracted before the first extraction", async () => {
    const id = await createScenario();
    const error = errorOf(await call(graph, "", { params: { id } }), 409, "CONFLICT");
    expect(error.details).toMatchObject({ reason: "not_extracted" });
  });

  it("returns nodes by salience, links only between returned nodes, and truncates at the limit", async () => {
    const id = await readyScenario();
    const full = dataOf<Graph>(await call(graph, "", { params: { id } }));
    expect(full.nodes.length).toBeGreaterThan(1);
    const saliences = full.nodes.map((n) => n.salience);
    expect(saliences).toEqual(saliences.toSorted((a, b) => b - a));
    expect([full.stale, full.truncated, full.facts.length <= 100]).toEqual([false, false, true]);
    expect(full.nodes.every((n) => n.isSubject === false)).toBe(true);
    const one = dataOf<Graph>(await call(graph, "", { params: { id }, query: { limit: 1 } }));
    const ids = new Set(one.nodes.map((n) => n.id));
    const linksInside = one.links.every((l) => ids.has(l.source) && ids.has(l.target));
    expect([one.nodes.length, one.truncated, linksInside]).toEqual([1, true, true]);
  });

  it("filters by entity types and rejects unknown ones", async () => {
    const id = await readyScenario();
    const products = dataOf<Graph>(
      await call(graph, "", { params: { id }, query: { types: "product,brand" } }),
    );
    expect(products.nodes.every((n) => ["product", "brand"].includes(n.type))).toBe(true);
    errorOf(
      await call(graph, "", { params: { id }, query: { types: "planet" } }),
      400,
      "VALIDATION",
    );
    errorOf(await call(graph, "", { params: { id }, query: { limit: 2001 } }), 400, "VALIDATION");
  });

  it("marks the subject entity once a world spec names it (G10)", async () => {
    const id = await readyScenario();
    const before = dataOf<Graph>(await call(graph, "", { params: { id } }));
    const target = before.nodes[0];
    if (!target) throw new Error("graph has no nodes");
    const spec = testSpec({
      subject: { name: target.name.toUpperCase(), kind: "product", aliases: [], isPublic: false },
    });
    await (
      await getRepositories()
    ).worlds.insert({
      scenarioId: id,
      name: "World A v1 · seed 1",
      seed: 1,
      targetSize: 20,
      specSource: "generated",
      spec,
    });
    const after = dataOf<Graph>(await call(graph, "", { params: { id } }));
    expect(after.nodes.filter((n) => n.isSubject).map((n) => n.id)).toEqual([target.id]);
  });
});
