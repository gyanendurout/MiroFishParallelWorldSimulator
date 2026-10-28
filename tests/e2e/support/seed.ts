import { expect, type APIRequestContext } from "@playwright/test";

import { createScenarioWithSeed, extract, waitFor } from "./api";

/**
 * World, run-group, report and interview set-up through the public routes (API.md R10, R14, R22, R27, R28) in mock
 * mode. A quick world and run group take seconds; `seedRunGroup` chains them for specs that need a finished run.
 */
type Envelope<T> = { ok: true; data: T } | { ok: false; error: { code: string; message: string } };

const SETUP_TIMEOUT_MS = 180_000;
const RUN_TIMEOUT_MS = 240_000;
const PANEL_AGENTS = 6;
const FINISHED_GROUP = ["completed", "completed_partial", "failed", "cancelled"];

export type SeededRun = Readonly<{ scenarioId: string; worldId: string; groupId: string }>;

async function data<T>(response: { json: () => Promise<unknown> }): Promise<T> {
  const body = (await response.json()) as Envelope<T>;
  expect(body.ok, JSON.stringify(body)).toBe(true);
  return (body as { ok: true; data: T }).data;
}

/** Scenario with a seed, extracted and ready. */
export async function readyScenario(request: APIRequestContext): Promise<string> {
  const scenarioId = await createScenarioWithSeed(request);
  await extract(request, scenarioId);
  await waitFor<{ scenario: { status: string } }>(
    request,
    `/api/scenarios/${scenarioId}`,
    (value) => value.scenario.status === "ready",
    SETUP_TIMEOUT_MS,
  );
  return scenarioId;
}

export async function buildWorld(request: APIRequestContext, scenarioId: string): Promise<string> {
  const created = await data<{ world: { id: string } }>(
    await request.post(`/api/scenarios/${scenarioId}/worlds`, { data: { preset: "quick" } }),
  );
  const worldId = created.world.id;
  await waitFor<{ world: { status: string } }>(
    request,
    `/api/worlds/${worldId}?limit=1`,
    (value) => value.world.status === "ready",
    SETUP_TIMEOUT_MS,
  );
  return worldId;
}

/** Starts a quick run group on `worldId` and waits until it has finished. */
export async function runGroup(
  request: APIRequestContext,
  worldId: string,
  label: string,
  price: number,
  config: Readonly<Record<string, unknown>> = {},
): Promise<string> {
  const created = await data<{ runGroup: { id: string } }>(
    await request.post("/api/run-groups", {
      data: {
        worldId,
        variant: { label, variables: { price } },
        config: { preset: "quick", ...config },
        autoReport: false,
      },
    }),
  );
  const groupId = created.runGroup.id;
  await waitFor<{ runGroup: { status: string } }>(
    request,
    `/api/run-groups/${groupId}`,
    (value) => FINISHED_GROUP.includes(value.runGroup.status),
    RUN_TIMEOUT_MS,
  );
  return groupId;
}

/** Scenario → extract → quick world → one finished quick run group ($219). */
export async function seedRunGroup(request: APIRequestContext): Promise<SeededRun> {
  const scenarioId = await readyScenario(request);
  const worldId = await buildWorld(request, scenarioId);
  const groupId = await runGroup(request, worldId, "$219", 219);
  return { scenarioId, worldId, groupId };
}

/** Writes a report over `groupIds` and waits until it has finished (ready, partial or failed). */
export async function writeReport(request: APIRequestContext, groupIds: readonly string[]): Promise<string> {
  const created = await data<{ report: { id: string } }>(
    await request.post("/api/reports", {
      data: { runGroupIds: groupIds, template: "launch_pricing_memo" },
    }),
  );
  const id = created.report.id;
  await waitFor<{ report: { status: string } }>(
    request,
    `/api/reports/${id}`,
    (value) => !["queued", "generating"].includes(value.report.status),
    SETUP_TIMEOUT_MS,
  );
  return id;
}

/** A finished panel of random agents with an open and a scale question; resolves with the interview id. */
export async function runPanel(request: APIRequestContext, groupId: string): Promise<string> {
  const created = await data<{ interview: { id: string } }>(
    await request.post("/api/interviews/panel", {
      data: {
        runGroupId: groupId,
        replicaIndex: 0,
        title: "Launch reaction",
        selection: { mode: "random", k: PANEL_AGENTS },
        questions: [
          { id: "reaction", type: "open", text: "What is your first reaction to this paddle?" },
          {
            id: "intent",
            type: "scale",
            text: "How likely are you to buy it?",
            scale: { min: 1, max: 5, anchors: ["Not at all", "Definitely"] },
          },
        ],
      },
    }),
  );
  const id = created.interview.id;
  await waitFor<{ interview: { status: string } }>(
    request,
    `/api/interviews/${id}`,
    (value) => ["completed", "failed"].includes(value.interview.status),
    SETUP_TIMEOUT_MS,
  );
  return id;
}
