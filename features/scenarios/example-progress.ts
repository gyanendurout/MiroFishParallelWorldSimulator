import { scenarioHref } from "@/lib/utils/routes";

export type ExampleStage = "extracting" | "ready" | "building_world" | "running";

const MESSAGES: Readonly<Record<ExampleStage, string>> = {
  extracting: "Example started: reading its seeds.",
  ready: "Example started: the world is next.",
  building_world: "Example started: building the world.",
  running: "Example started: the baseline run is playing.",
};

/**
 * What the dashboard says and where it goes after `tryExampleAction` answers. The pipeline continues after the
 * response (extract, build the world, start the baseline run), so only a run that already started lands on the Runs
 * tab; earlier stages land on the overview, whose checklist and header follow the rest live.
 */
export function exampleProgress(scenarioId: string, stage: ExampleStage): { message: string; href: string } {
  return {
    message: MESSAGES[stage],
    href: stage === "running" ? scenarioHref(scenarioId, { tab: "runs" }) : scenarioHref(scenarioId),
  };
}
