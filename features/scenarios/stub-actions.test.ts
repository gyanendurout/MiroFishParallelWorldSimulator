import { beforeEach, describe, expect, it, vi } from "vitest";

import { createScenarioAction, deleteScenarioAction, updateScenarioAction } from "./stub-actions";
import { stubDb } from "./stub-db";
import { getScenarioHub, listScenarios } from "./stub-queries";

vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));

const QUESTION = "How will club players react to a $219 paddle?";

beforeEach(() => {
  stubDb().scenarios.clear();
  stubDb().requests.clear();
});

describe("scenario stub actions (API.md R1, R4, R5)", () => {
  it("creates a draft and replays a repeated requestId", async () => {
    const requestId = "0192f1c4-0000-7000-8000-000000000001";

    const first = await createScenarioAction({
      requestId,
      question: QUESTION,
      template: "launch_pricing",
    });
    const again = await createScenarioAction({
      requestId,
      question: QUESTION,
      template: "launch_pricing",
    });

    expect(first.ok && first.data.scenario.status).toBe("draft");
    expect(again.ok && first.ok && again.data.scenario.id).toBe(first.ok && first.data.scenario.id);
    expect((await listScenarios()).items).toHaveLength(1);
  });

  it("refuses a short question with VALIDATION issues on the field", async () => {
    const result = await createScenarioAction({ question: "short", template: "launch_pricing" });

    expect(result).toMatchObject({
      ok: false,
      error: { code: "VALIDATION", details: { issues: [{ path: "question" }] } },
    });
  });

  it("merges settings on update and answers NOT_FOUND for unknown ids", async () => {
    const created = await createScenarioAction({ question: QUESTION, template: "launch_pricing" });
    const id = created.ok ? created.data.scenario.id : "";

    await updateScenarioAction(id, { settings: { populationSize: 120 } });
    const hub = await getScenarioHub(id);
    const missing = await updateScenarioAction("nope", { title: "x" });

    expect(hub.scenario.settings).toMatchObject({ populationSize: 120, segmentSource: "seeds" });
    expect(missing).toMatchObject({ ok: false, error: { code: "NOT_FOUND" } });
  });

  it("refuses to delete while a run is active and deletes otherwise", async () => {
    const created = await createScenarioAction({ question: QUESTION, template: "launch_pricing" });
    const id = created.ok ? created.data.scenario.id : "";
    const stored = stubDb().scenarios.get(id);
    if (!stored) throw new Error("missing");
    const runGroup = { id: "g", label: "$219", status: "running", completedAt: null } as const;
    stubDb().scenarios.set(id, { ...stored, lastRunGroup: runGroup });

    const blocked = await deleteScenarioAction(id);
    stubDb().scenarios.set(id, stored);
    const deleted = await deleteScenarioAction(id);

    expect(blocked).toMatchObject({ ok: false, error: { details: { reason: "jobs_active" } } });
    expect(deleted.ok).toBe(true);
    await expect(getScenarioHub(id)).rejects.toThrow("Scenario not found.");
  });
});
