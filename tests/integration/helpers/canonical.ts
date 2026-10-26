import type { ReportRecord, RunGroupRecord, ScenarioRecord } from "@/lib/db/repositories";
import type { EngineContext } from "@/lib/engine/context";
import { defaultRunEvents, type RunEventDraft } from "@/lib/engine/rounds/events";
import { canonicalRunExport } from "@/lib/engine/runs/digest";
import type { PanelQuestion } from "@/lib/engine/schemas";
import type { InlineDriver } from "@/lib/jobs/drivers/inline";
import { eventIds, jobEvent } from "@/lib/jobs/events";
import type { JobEngine } from "@/lib/jobs/functions/steps";
import { exampleByKey } from "@/lib/templates";

import {
  buildWorld,
  createPanel,
  createRunGroup,
  createWorldRow,
  scenarioWithKnowledge,
  seedScenario,
  type FactoryEvent,
} from "./engine-factories";
import { createTestJobs } from "./jobs";
import { completeReplica, runReplica } from "./run-replica";
import type { TestEngine } from "./test-context";

export const LAUNCH_EVENT: FactoryEvent = {
  day: 1,
  time: "10:00",
  authorKind: "brand",
  actorRole: "brand",
  platform: "feed",
  title: "Launch",
  content: "Meet {{subject}} at ${{price}}.",
  variables: { price: 249 },
};

export type ReplicaSetupOptions = {
  readonly replicas?: number;
  readonly maxCostUsd?: number;
  readonly size?: number;
  readonly maxActivePerRound?: number;
  readonly autoReport?: boolean;
  readonly maxGroupCostUsd?: number;
};

/** Scenario → world (12 agents unless `size`; seed 7) → one-replica group (uniform-12h × 3) with the launch event. */
export async function replicaSetup(
  ctx: EngineContext,
  options: ReplicaSetupOptions = {},
): Promise<{ runId: string; groupId: string; runIds: string[] }> {
  const scenario = await scenarioWithKnowledge(ctx);
  const world = await buildWorld(ctx, scenario.id, { size: options.size ?? 12, seed: 7 });
  const config = {
    replicas: options.replicas ?? 1,
    ...(options.maxCostUsd ? { maxCostUsd: options.maxCostUsd } : {}),
    ...(options.maxGroupCostUsd ? { maxGroupCostUsd: options.maxGroupCostUsd } : {}),
    ...(options.maxActivePerRound ? { maxActivePerRound: options.maxActivePerRound } : {}),
  };
  const { group, runs } = await createRunGroup(ctx, {
    world,
    config,
    events: [LAUNCH_EVENT],
    ...(options.autoReport === undefined ? {} : { autoReport: options.autoReport }),
  });
  return { runId: runs[0]?.id ?? "", groupId: group.id, runIds: runs.map((r) => r.id) };
}

export const canonicalRun = canonicalRunExport;

/** A 12-agent world with the launch event, `replicas` replicas each run through runReplica (no finalize); same shape as replicaSetup. */
export async function finishedGroup(
  ctx: EngineContext,
  input: { readonly replicas?: number } = {},
): Promise<{ runId: string; groupId: string; runIds: string[] }> {
  const setup = await replicaSetup(ctx, { replicas: input.replicas ?? 1 });
  for (const id of setup.runIds) await runReplica(ctx, id);
  return setup;
}

const INTERVIEW_LAUNCH = [
  {
    day: 1,
    time: "10:00",
    authorKind: "brand" as const,
    actorRole: "brand" as const,
    platform: "feed" as const,
    title: "Launch",
    content: "Meet {{subject}} at ${{price}}.",
    variables: { price: 249 },
  },
];

/** A 12-agent world with a launch event and `replicas` fully simulated replicas, returning the group record (interview tests). */
export async function finishedGroupRecord(
  ctx: EngineContext,
  input: { readonly replicas: number },
): Promise<{ group: RunGroupRecord; runIds: string[] }> {
  const scenario = await scenarioWithKnowledge(ctx);
  const world = await buildWorld(ctx, scenario.id, { size: 12, seed: 7 });
  const { group, runs } = await createRunGroup(ctx, {
    world,
    config: { replicas: input.replicas },
    events: INTERVIEW_LAUNCH,
  });
  for (const run of runs) await runReplica(ctx, run.id);
  return { group, runIds: runs.map((r) => r.id) };
}

/** A group whose replicas all ran and finalized (usable for reports), with its record and scenario (report tests). */
export async function reportGroup(
  ctx: EngineContext,
  input: { readonly replicas?: number } = {},
): Promise<{ group: RunGroupRecord; scenario: ScenarioRecord; runIds: string[] }> {
  const setup = await replicaSetup(ctx, { replicas: input.replicas ?? 2 });
  for (const id of setup.runIds) await completeReplica(ctx, id);
  const group = await ctx.repos.runGroups.findById(setup.groupId);
  const scenario = group ? await ctx.repos.scenarios.findById(group.scenarioId) : null;
  if (!group || !scenario) throw new Error("report group setup failed");
  return { group, scenario, runIds: setup.runIds };
}

export const PIPELINE_QUESTIONS: PanelQuestion[] = [
  { id: "q-psm", type: "price_psm", text: "At what prices would the paddle feel too cheap, a bargain, getting expensive or too expensive?", productLabel: "Kestrel Apex Foam", choiceMode: "single" },
  { id: "q-gg", type: "price_gg", text: "How likely are you to buy it in the next 3 months at $X?", prices: [199, 249, 299, 333], productLabel: "Kestrel Apex Foam", choiceMode: "single" },
  { id: "q-recommend", type: "scale", text: "How likely are you to recommend it to a friend?", scale: { min: 1, max: 5, anchors: ["not at all", "unlikely", "maybe", "likely", "very likely"] }, choiceMode: "single" },
];

/** A facade event draft as the group factory's input (Phase 3's createRunGroup resolves authorRole to an agent the same way). */
const factoryEvent = (e: RunEventDraft): FactoryEvent => ({
  day: e.day, time: e.time, authorKind: e.authorKind, ...(e.authorRole ? { actorRole: e.authorRole } : {}), authorLabel: e.authorLabel, platform: e.platform,
  ...(e.communitySlug ? { communitySlug: e.communitySlug } : {}), title: e.title, content: e.content, variables: e.variables, aboutSubject: e.aboutSubject,
});

/** Report content without ids, hashes of ids or timestamps (FR-MOCK-03): markers and evidence are pack refs. */
export function canonicalReport(r: ReportRecord) {
  return {
    title: r.title, status: r.status, predictions: r.predictions, verdict: r.verdict, bottomLine: r.bottomLine,
    sections: r.sections.map((s) => ({ id: s.id, status: s.status, bodyMd: s.bodyMd, charts: s.charts, evidence: s.evidence.map((e) => ({ ref: e.ref, quote: e.quote })) })),
  };
}

export type PipelineResult = { readonly scenarioId: string; readonly worldId: string; readonly groupId: string; readonly runIds: readonly string[]; readonly jobs: InlineDriver<JobEngine> };

/** ENGINE §21.2 setup through the job definitions; `failOnce` arms the inline driver's fault hook before the replicas run. */
export async function runPipeline(t: TestEngine, options: { readonly failOnce?: string } = {}): Promise<PipelineResult> {
  const jobs = createTestJobs(t);
  const ex1 = exampleByKey("ex1-premium-ladder");
  if (!ex1) throw new Error("example 1 missing");
  const seedText = ex1.seeds[0]?.text;
  const { scenario } = await seedScenario(t.ctx, { ...(seedText ? { seedText } : {}), settings: { segmentSource: "library", libraryShares: { ...ex1.segmentMix }, defaultReportTemplate: "launch_pricing_memo" } });
  await t.ctx.repos.scenarios.transition(scenario.id, "ingesting", { error: null });
  await jobs.enqueue(jobEvent("scenario/extract.requested", { scenarioId: scenario.id }, eventIds.extract(scenario.id, 1)));
  await jobs.drain();
  const world = await createWorldRow(t.ctx, scenario.id, { size: 12, seed: 7, specSource: "library" });
  await jobs.enqueue(jobEvent("world/build.requested", { scenarioId: scenario.id, worldId: world.id, reuseSpec: false }, eventIds.worldBuild(world.id, 1)));
  await jobs.drain();
  const built = await t.ctx.repos.worlds.findById(world.id);
  if (!built?.spec) throw new Error("the world did not build");
  const events = defaultRunEvents({ template: "launch_pricing", spec: built.spec, variables: { price: 249 } }).map(factoryEvent);
  const { group, runs } = await createRunGroup(t.ctx, { world: built, label: "$249", variables: { price: 249 }, events, autoReport: true, config: { replicas: 2, maxActivePerRound: 12 } });
  if (options.failOnce) jobs.failOnce(options.failOnce);
  await jobs.enqueue(jobEvent("run/start.requested", { runGroupId: group.id }, eventIds.runStart(group.id)));
  await jobs.drain();
  return { scenarioId: scenario.id, worldId: world.id, groupId: group.id, runIds: runs.map((r) => r.id), jobs };
}

export async function runPanelJob(t: TestEngine, jobs: InlineDriver<JobEngine>, input: { readonly runId: string; readonly groupId: string }): Promise<string> {
  const panel = await createPanel(t.ctx, { runId: input.runId, runGroupId: input.groupId, selection: { kind: "all" }, questions: PIPELINE_QUESTIONS });
  await jobs.enqueue(jobEvent("interview/panel.requested", { interviewId: panel.id }, eventIds.panel(panel.id, 1)));
  await jobs.drain();
  return panel.id;
}
