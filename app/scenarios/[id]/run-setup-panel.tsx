import { presetFacts, type PresetId } from "@/components/shared/preset-facts";
import {
  RunSetupSheet,
  type PresetPlan,
  type RunSetupActions,
} from "@/features/runs/components/run-setup-sheet";
import type { RunEventForm } from "@/features/runs/run-setup-model";
import type { ScenarioHubDto } from "@/features/scenarios/queries";
// Contract stub (plan §0.3): switch to "@/features/runs/actions" when Lane B T3.3 lands (T4.7.5 at the latest).
import {
  createRunGroupAction,
  draftVariantAction,
  estimateRunGroupAction,
} from "@/features/runs/stub-actions";
import { ROUND_SCHEDULES, RUN_PRESETS, scenarioTemplate } from "@/lib/templates";

const ACTIONS: RunSetupActions = {
  create: createRunGroupAction,
  estimate: estimateRunGroupAction,
  draftVariant: draftVariantAction,
};
const PRESET_IDS: readonly PresetId[] = ["quick", "standard", "thorough"];

function plansOf(): Record<PresetId, PresetPlan> {
  return Object.fromEntries(
    PRESET_IDS.map((id) => [id, { replicas: RUN_PRESETS[id].replicas, schedule: RUN_PRESETS[id].schedule }]),
  ) as Record<PresetId, PresetPlan>;
}

/** The template's default events, in the form the sheet edits (content keeps its `{{var}}` placeholders). */
function defaultEventsOf(template: ScenarioHubDto["scenario"]["template"]): RunEventForm[] {
  return scenarioTemplate(template).defaultEvents.map((event) => ({
    day: event.day,
    time: event.time,
    title: event.title,
    content: event.content,
    authorKind: event.authorKind,
    authorLabel: event.authorLabel,
    platform: event.platform,
    communitySlug: event.communitySlug,
  }));
}

type PanelProps = Readonly<{
  hub: ScenarioHubDto;
  world: ScenarioHubDto["worlds"][number];
}>;

/** Props for the New run sheet from the template catalogue (C6); the sheet itself reads `?new=1`. */
export function RunSetupPanel({ hub, world }: PanelProps) {
  return (
    <RunSetupSheet
      scenarioId={hub.scenario.id}
      world={{ id: world.id, size: world.targetSize }}
      baseSeed={hub.scenario.seed}
      presets={presetFacts(RUN_PRESETS)}
      plans={plansOf()}
      schedules={Object.values(ROUND_SCHEDULES).map((s) => ({ id: s.id, label: s.label, hours: s.hours }))}
      defaultEvents={defaultEventsOf(hub.scenario.template)}
      actions={ACTIONS}
    />
  );
}
