import { describe, expect, it } from "vitest";

import { POST as createRunGroupRoute } from "@/app/api/run-groups/route";
import { POST as rebuild } from "@/app/api/worlds/[id]/rebuild/route";
import { GET as getWorld } from "@/app/api/worlds/[id]/route";
import { PATCH as patchSpec } from "@/app/api/worlds/[id]/spec/route";
import type { WorldPageDto } from "@/features/worlds/queries";
import type { WorldDto } from "@/lib/engine/schemas/dto";

import { drainJobs, holdJobs, setupApiDatabase } from "../helpers/api-db";
import { TINY_RUN, readyWorld } from "../helpers/fixtures";
import { call, dataOf, errorOf } from "../helpers/route";

setupApiDatabase();
type Edited = { world: WorldDto; mode: string };
const patch = (id: string, spec: unknown) =>
  call(patchSpec, "", { params: { id }, method: "PATCH", json: { spec } });

async function editedSpecOf(worldId: string): Promise<Record<string, unknown>> {
  const view = dataOf<WorldPageDto>(await call(getWorld, "", { params: { id: worldId } }));
  const spec = view.world.spec as unknown as { segments: { name: string }[] };
  return {
    ...spec,
    segments: spec.segments.map((segment, index) =>
      index === 0 ? { ...segment, name: "Edited seniors" } : segment,
    ),
  };
}

describe("PATCH /api/worlds/:id/spec (R12)", () => {
  it("rebuilds in place (202) while the world has no run groups", async () => {
    const { worldId } = await readyWorld();
    const enqueue = holdJobs();
    const edited = dataOf<Edited>(await patch(worldId, await editedSpecOf(worldId)), 202);
    expect(edited).toMatchObject({
      mode: "rebuilt_in_place",
      world: { id: worldId, status: "queued", specSource: "edited" },
    });
    expect(enqueue).toHaveBeenCalledWith(
      expect.objectContaining({
        id: `world-build:${worldId}:2`,
        data: expect.objectContaining({ reuseSpec: true }),
      }),
    );
    expect(
      errorOf(await patch(worldId, await editedSpecOf(worldId)), 409, "CONFLICT").details,
    ).toMatchObject({ reason: "building" });
  });

  it("runs the in-place rebuild through the build job and keeps the edit", async () => {
    const { worldId } = await readyWorld();
    dataOf(await patch(worldId, await editedSpecOf(worldId)), 202);
    await drainJobs();
    const view = dataOf<WorldPageDto>(await call(getWorld, "", { params: { id: worldId } }));
    expect(view.world.status).toBe("ready");
    expect(view.segments.map((segment) => segment.name)).toContain("Edited seniors");
    expect(view.agents.items.length).toBeGreaterThan(0);
  });

  it("creates a new version with the same seed (201) once run groups exist, leaving the original untouched", async () => {
    const { worldId } = await readyWorld();
    holdJobs();
    dataOf(
      await call(createRunGroupRoute, "/api/run-groups", { json: { worldId, ...TINY_RUN } }),
      201,
    );
    const edited = dataOf<Edited>(await patch(worldId, await editedSpecOf(worldId)), 201);
    expect(edited).toMatchObject({
      mode: "new_world",
      world: { parentWorldId: worldId, seed: 7, version: 2, name: "World A v2 · seed 7" },
    });
    expect(
      dataOf<WorldPageDto>(await call(getWorld, "", { params: { id: worldId } })).world.status,
    ).toBe("ready");
  });

  it("returns VALIDATION with the repair log for an unusable spec", async () => {
    const { worldId } = await readyWorld();
    expect(
      errorOf(await patch(worldId, { segments: [] }), 400, "VALIDATION").details,
    ).toMatchObject({
      reason: "spec_invalid",
      repairLog: expect.any(Array),
    });
  });
});

describe("POST /api/worlds/:id/rebuild (R13)", () => {
  it("rebuilds a run-less world and refuses one with run groups", async () => {
    const { worldId } = await readyWorld();
    const other = await readyWorld(); // build both fixtures before holding jobs
    const enqueue = holdJobs();
    expect(
      dataOf<{ world: WorldDto }>(
        await call(rebuild, "", { params: { id: worldId }, method: "POST" }),
        202,
      ).world.status,
    ).toBe("queued");
    expect(enqueue).toHaveBeenCalledWith(
      expect.objectContaining({ id: `world-build:${worldId}:2` }),
    );
    dataOf(
      await call(createRunGroupRoute, "/api/run-groups", {
        json: { worldId: other.worldId, ...TINY_RUN },
      }),
      201,
    );
    expect(
      errorOf(
        await call(rebuild, "", { params: { id: other.worldId }, method: "POST" }),
        409,
        "CONFLICT",
      ).details,
    ).toMatchObject({ reason: "has_run_groups" });
  });
});
