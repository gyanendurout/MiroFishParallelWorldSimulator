"use client";

import { useRouter } from "next/navigation";

import { PageHeader } from "@/components/layout/page-header";
import { StatusPill } from "@/components/shared/status-pill";

import { currentWorld, hubMeta, hubPill, primaryAction, toHubState } from "../hub-model";
import type { ScenarioHubDto } from "../queries";
import { EditQuestion } from "./edit-question";
import { HubActions, type HubActionHandlers } from "./hub-actions";
import { ScenarioCardMenu } from "./scenario-card-menu";

type HubHeaderProps = Readonly<{
  hub: ScenarioHubDto;
  templateLabel: string;
  handlers: HubActionHandlers;
}>;

function deleteConsequence(hub: ScenarioHubDto): string {
  const { counts } = hub.scenario;
  const part = (n: number, noun: string) => `${n} ${noun}${n === 1 ? "" : "s"}`;
  const parts = [
    part(counts.seeds, "seed"),
    part(counts.worlds, "world"),
    part(counts.runGroups, "run"),
    part(counts.reports, "report"),
    part(counts.interviews, "interview"),
  ];
  return `Deletes ${parts.slice(0, -1).join(", ")} and ${parts.at(-1)}. This can’t be undone.`;
}

/** UI §6.3: kicker (template · pill) → question → readout meta → the one primary action. */
export function HubHeader({ hub, templateLabel, handlers }: HubHeaderProps) {
  const router = useRouter();
  const pill = hubPill(hub);
  const world = currentWorld(hub.worlds);
  const { scenario } = hub;
  return (
    <PageHeader
      kicker={
        <>
          <span className="kicker">{templateLabel}</span>
          <StatusPill live status={pill.status} label={pill.label} />
        </>
      }
      title={scenario.question}
      meta={hubMeta(hub)}
      actions={
        <>
          <HubActions
            scenarioId={scenario.id}
            worldId={world?.id ?? null}
            action={primaryAction(toHubState(hub))}
            handlers={handlers}
          />
          <EditQuestion
            scenarioId={scenario.id}
            question={scenario.question}
            locked={hub.worlds.length > 0}
          />
          <ScenarioCardMenu
            id={scenario.id}
            title={scenario.title}
            question={scenario.question}
            deleteConsequence={deleteConsequence(hub)}
            afterDelete={() => router.push("/")}
          />
        </>
      }
    />
  );
}
