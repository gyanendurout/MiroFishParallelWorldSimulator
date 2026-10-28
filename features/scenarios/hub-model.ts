import { pillForRunStatus, type PillStatus } from "@/components/shared/status-pill";
import { formatDate, formatUsd } from "@/lib/utils/format";
import { reportHref, scenarioHref } from "@/lib/utils/routes";

import type { ScenarioHubDto } from "./queries";

/** The pipeline facts the hub header and Overview need; `toHubState` is the only reader of the R3 field names. */
export type HubState = Readonly<{
  scenarioId: string;
  status: "draft" | "ingesting" | "ready" | "failed";
  knowledgeStale: boolean;
  seedCount: number;
  entityCount: number;
  world: Readonly<{
    id: string;
    status: "queued" | "building" | "ready" | "failed";
    agents: number;
  }> | null;
  runGroupCount: number;
  latestReport: Readonly<{ id: string; status: string }> | null;
}>;
export type HubActionKind = "link" | "extract" | "buildWorld" | "retryWorld" | "newRun";
export type HubAction = Readonly<{ label: string; kind: HubActionKind; href?: string }>;
export type PipelineStep = Readonly<{ id: string; label: string; done: boolean; count: string }>;

/** UI §6.3: the single primary action follows the pipeline. */
export function primaryAction(hub: HubState): HubAction | null {
  if (hub.status === "draft" && hub.seedCount === 0) {
    return {
      label: "Add seeds",
      kind: "link",
      href: `/scenarios/new?draft=${hub.scenarioId}&step=2`,
    };
  }
  if (hub.status === "draft") return { label: "Extract knowledge", kind: "extract" };
  if (hub.status === "failed") return { label: "Retry extraction", kind: "extract" };
  if (hub.status === "ingesting") return null;
  if (hub.knowledgeStale) return { label: "Re-extract", kind: "extract" };
  if (!hub.world) return { label: "Build world", kind: "buildWorld" };
  if (hub.world.status === "failed") return { label: "Retry build", kind: "retryWorld" };
  if (hub.world.status !== "ready") return null;
  if (hub.latestReport?.status === "ready") {
    return {
      label: "Read latest report",
      kind: "link",
      href: reportHref(hub.latestReport.id),
    };
  }
  return {
    label: "Start run",
    kind: "newRun",
    href: scenarioHref(hub.scenarioId, { tab: "runs", new: "1" }),
  };
}

export function pipeline(hub: HubState): PipelineStep[] {
  return [
    { id: "seeds", label: "Seeds", done: hub.seedCount > 0, count: String(hub.seedCount) },
    {
      id: "knowledge",
      label: "Knowledge",
      done: hub.status === "ready",
      count: String(hub.entityCount),
    },
    {
      id: "world",
      label: "World",
      done: hub.world?.status === "ready",
      count: hub.world ? `${hub.world.agents} agents` : "—",
    },
    { id: "runs", label: "Runs", done: hub.runGroupCount > 0, count: String(hub.runGroupCount) },
  ];
}

/** The newest world is the current one (versions only grow). */
export function currentWorld(
  worlds: ScenarioHubDto["worlds"],
): ScenarioHubDto["worlds"][number] | null {
  return worlds.toSorted((a, b) => b.version - a.version)[0] ?? null;
}

export function toHubState(hub: ScenarioHubDto): HubState {
  const world = currentWorld(hub.worlds);
  const report = hub.reports.toSorted((a, b) => b.createdAt.localeCompare(a.createdAt))[0];
  return {
    scenarioId: hub.scenario.id,
    status: hub.scenario.status,
    knowledgeStale: hub.scenario.knowledgeStale,
    seedCount: hub.seeds.length,
    entityCount: hub.scenario.knowledgeStats?.entities ?? 0,
    world: world ? { id: world.id, status: world.status, agents: world.targetSize } : null,
    runGroupCount: hub.runGroups.length,
    latestReport: report ? { id: report.id, status: report.status } : null,
  };
}

type Pill = Readonly<{ status: PillStatus; label?: string }>;

/** The scenario's one status pill: extraction, then the world, then the newest run group. */
export function hubPill(hub: ScenarioHubDto): Pill {
  const { scenario } = hub;
  if (scenario.status === "draft") return { status: "draft" };
  if (scenario.status === "failed") return { status: "failed" };
  if (scenario.status === "ingesting") return { status: "mapping" };
  const world = currentWorld(hub.worlds);
  if (world && (world.status === "queued" || world.status === "building")) {
    return { status: "building" };
  }
  if (world?.status === "failed") return { status: "failed" };
  const group = hub.runGroups.toSorted((a, b) => b.createdAt.localeCompare(a.createdAt))[0];
  if (group) return { status: pillForRunStatus(group.status) };
  return world ? { status: "ready" } : { status: "ready", label: "Ready" };
}

const plural = (n: number, singular: string, many: string = `${singular}s`): string =>
  `${n} ${n === 1 ? singular : many}`;

/** UI §6.3 readout line: "3 seeds · 214 entities · 80 agents · 3 runs · $1.96 · created Oct 14, 2026". */
export function hubMeta(hub: ScenarioHubDto): string[] {
  const world = currentWorld(hub.worlds);
  const entities = hub.scenario.knowledgeStats?.entities;
  return [
    plural(hub.seeds.length, "seed"),
    ...(entities ? [plural(entities, "entity", "entities")] : []),
    ...(world ? [`${world.targetSize} agents`] : []),
    plural(hub.runGroups.length, "run"),
    formatUsd(hub.scenario.costUsd),
    `created ${formatDate(hub.scenario.createdAt)}`,
  ];
}
