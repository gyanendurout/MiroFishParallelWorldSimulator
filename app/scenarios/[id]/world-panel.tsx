import { currentWorld } from "@/features/scenarios/hub-model";
import type { ScenarioHubDto } from "@/features/scenarios/queries";
import type { BuildHandlers } from "@/features/worlds/components/build-world-panel";
import { WorldTab } from "@/features/worlds/components/world-tab";
// Contract stub (plan §0.3): switch to "@/features/worlds/actions" when Lane B T3.3 lands (T4.7.5 at the latest).
import { createWorldAction, rebuildWorldAction } from "@/features/worlds/stub-actions";

import { loadWorldPage, worldVersionsOf } from "./load";

const HANDLERS: BuildHandlers = { build: createWorldAction, rebuild: rebuildWorldAction };

type Props = Readonly<{
  hub: ScenarioHubDto;
  worldParam: string | undefined;
  interviewGroupId: string | null;
}>;

/** The World tab: loads the shown world's page (segments, agents) and composes the version menu. */
export async function WorldPanel({ hub, worldParam, interviewGroupId }: Props) {
  const shown = hub.worlds.find((w) => w.id === worldParam) ?? currentWorld(hub.worlds);
  const page = shown?.status === "ready" ? await loadWorldPage(shown.id) : null;
  return (
    <WorldTab
      scenarioId={hub.scenario.id}
      worlds={hub.worlds.map((w) => ({
        id: w.id,
        version: w.version,
        status: w.status,
        builtAt: w.builtAt,
        createdAt: w.createdAt,
        progress: w.progress,
        error: w.error,
      }))}
      versions={worldVersionsOf(hub)}
      selectedId={shown?.id ?? null}
      page={page}
      interviewGroupId={interviewGroupId}
      handlers={HANDLERS}
    />
  );
}
