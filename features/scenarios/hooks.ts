"use client";

import { usePolledResource } from "@/components/shared/use-polled-resource";

import type { ScenarioHubDto } from "./queries";

const WORLD_BUSY = new Set(["queued", "building"]);
const GROUP_BUSY = new Set(["queued", "running"]);
const REPORT_BUSY = new Set(["queued", "generating"]);

/** Nothing is in progress: extraction, world builds, run groups and reports are all settled. */
export function isHubSettled(hub: ScenarioHubDto): boolean {
  return (
    hub.scenario.status !== "ingesting" &&
    !hub.worlds.some((world) => WORLD_BUSY.has(world.status)) &&
    !hub.runGroups.some((group) => GROUP_BUSY.has(group.status)) &&
    !hub.reports.some((report) => REPORT_BUSY.has(report.status))
  );
}

/** A cheap fingerprint of what the page shows; a change tells server-rendered tabs to refresh. */
export function hubSignature(hub: ScenarioHubDto): string {
  return [
    hub.scenario.status,
    hub.scenario.updatedAt,
    `${hub.scenario.progress?.done ?? ""}/${hub.scenario.progress?.total ?? ""}`,
    ...hub.worlds.map((w) => `${w.id}:${w.status}:${w.progress?.phase ?? ""}:${w.progress?.done ?? ""}`),
    ...hub.runGroups.map((g) => `${g.id}:${g.status}`),
    ...hub.reports.map((r) => `${r.id}:${r.status}`),
  ].join("|");
}

/** Polls R3 while extraction, a world build, a run or a report is in progress (API §1.4). */
export function useScenarioHub(id: string, fallbackData: ScenarioHubDto) {
  const startsFixture = id.startsWith("fx-");
  return usePolledResource({
    url: startsFixture ? null : `/api/scenarios/${id}`,
    fallbackData,
    isTerminal: isHubSettled,
    versionOf: hubSignature,
  });
}
