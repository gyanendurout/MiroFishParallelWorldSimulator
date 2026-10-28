import { beforeAll, describe, expect, it, vi } from "vitest";

vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));

import { revalidatePath } from "next/cache";

import { createPanelAction, retryPanelAction } from "@/features/interviews/actions";
import type { CreatePanelBody } from "@/features/interviews/schemas";
import { createReportAction, retryReportAction } from "@/features/reports/actions";
import type { CreateReportBody } from "@/features/reports/schemas";
import {
  cancelRunGroupAction,
  createRunGroupAction,
  draftVariantAction,
  estimateRunGroupAction,
  resumeRunGroupAction,
} from "@/features/runs/actions";
import type { CreateRunGroupBody } from "@/features/runs/schemas";
import {
  createWorldAction,
  rebuildWorldAction,
  updateWorldSpecAction,
} from "@/features/worlds/actions";
import type { CreateWorldBody } from "@/features/worlds/schemas";

import { holdJobs, setupApiDatabase } from "../helpers/api-db";
import { finishedRunGroup } from "../helpers/fixtures";

setupApiDatabase("all");
let fixture: Awaited<ReturnType<typeof finishedRunGroup>>;
beforeAll(async () => {
  fixture = await finishedRunGroup();
});
const UNKNOWN = "0192f1c4-0000-7000-8000-000000000999";

describe("world, run, report and interview actions (API.md section 7.2)", () => {
  it("world actions return the envelope and revalidate the hub", async () => {
    holdJobs();
    expect(
      await createWorldAction(fixture.scenarioId, { size: 20 } as CreateWorldBody),
    ).toMatchObject({ ok: true, data: { world: { status: "queued" } } });
    expect(revalidatePath).toHaveBeenCalledWith(`/scenarios/${fixture.scenarioId}`);
    expect(await rebuildWorldAction(fixture.worldId)).toMatchObject({
      ok: false,
      error: { code: "CONFLICT", details: { reason: "has_run_groups" } },
    });
    expect(await updateWorldSpecAction(fixture.worldId, { segments: [] })).toMatchObject({
      ok: false,
      error: { code: "VALIDATION" },
    });
    expect(await createWorldAction("not-a-uuid", {})).toMatchObject({
      ok: false,
      error: { code: "VALIDATION" },
    });
  });

  it("drafts a variant, estimates it (with and without a world), creates it, cancels and resumes it", async () => {
    holdJobs();
    const drafted = await draftVariantAction(fixture.runGroupId);
    expect(drafted).toMatchObject({
      ok: true,
      data: {
        draft: {
          worldId: fixture.worldId,
          variant: { label: "" },
          clonedFromId: fixture.runGroupId,
        },
      },
    });
    const draft = drafted.ok ? drafted.data.draft : null;
    const input = {
      ...draft,
      variant: { label: "$249", variables: { price: 249 } },
    } as unknown as CreateRunGroupBody;
    expect(await estimateRunGroupAction(input)).toMatchObject({
      ok: true,
      data: { estimate: { usd: expect.any(Object) } },
    });
    expect(await estimateRunGroupAction({ agents: 40, replicas: 1 } as never)).toMatchObject({
      ok: true,
      data: { estimate: { usd: expect.any(Object) } },
    });
    const created = await createRunGroupAction(input);
    const id = created.ok ? created.data.runGroup.id : "";
    expect(created.ok).toBe(true);
    expect(revalidatePath).toHaveBeenCalledWith(`/runs/${id}`);
    expect(await cancelRunGroupAction(id)).toMatchObject({ ok: true, data: { cancelled: 1 } });
    expect(await resumeRunGroupAction(id)).toMatchObject({
      ok: true,
      data: { resumed: [expect.any(String)] },
    });
  });

  it("report and panel actions map errors into the envelope", async () => {
    holdJobs();
    expect(
      await createReportAction({ runGroupIds: [fixture.runGroupId] } as CreateReportBody),
    ).toMatchObject({ ok: true, data: { report: { status: "queued" } } });
    expect(await retryReportAction(UNKNOWN)).toMatchObject({
      ok: false,
      error: { code: "NOT_FOUND" },
    });
    const panel = {
      runGroupId: fixture.runGroupId,
      selection: { mode: "random", k: 5 },
      questions: [
        {
          id: "likely",
          type: "scale",
          text: "How likely are you to buy it?",
          scale: { min: 1, max: 5, anchors: ["No", "Yes"] },
        },
      ],
    };
    expect(await createPanelAction(panel as CreatePanelBody)).toMatchObject({
      ok: true,
      data: { interview: { kind: "panel" } },
    });
    expect(await createPanelAction({ ...panel, dryRun: true } as CreatePanelBody)).toEqual({
      ok: true,
      data: { estimate: { calls: expect.any(Number), usd: expect.any(Number) } },
    });
    expect(await retryPanelAction("not-a-uuid")).toMatchObject({
      ok: false,
      error: { code: "VALIDATION" },
    });
  });
});
