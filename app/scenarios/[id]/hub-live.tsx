"use client";

import { useRouter } from "next/navigation";
import { useEffect, useRef, type ReactNode } from "react";

import { startExtractionAction } from "@/features/knowledge/actions";
import type { HubActionHandlers } from "@/features/scenarios/components/hub-actions";
import { HubHeader } from "@/features/scenarios/components/hub-header";
import { HubTabs } from "@/features/scenarios/components/hub-tabs";
import { hubSignature, useScenarioHub } from "@/features/scenarios/hooks";
import type { HubTab } from "@/features/scenarios/hub-tabs-model";
import type { ScenarioHubDto } from "@/features/scenarios/queries";
// Contract stub (plan §0.3): switch to "@/features/worlds/actions" when Lane B T3.3 lands (T4.7.5 at the latest).
import { createWorldAction, rebuildWorldAction } from "@/features/worlds/stub-actions";

const HANDLERS: HubActionHandlers = {
  extract: startExtractionAction,
  buildWorld: (scenarioId) => createWorldAction(scenarioId, { requestId: crypto.randomUUID() }),
  retryWorld: rebuildWorldAction,
};

type HubLiveProps = Readonly<{
  hub: ScenarioHubDto;
  templateLabel: string;
  tab: HubTab;
  children: ReactNode;
}>;

/**
 * The one polling hook of the page (PD-08): header and tab strip read live data; when the data changes, the
 * server-rendered tab content refreshes once (API §1.4).
 */
export function HubLive(props: HubLiveProps) {
  // A fresh server render restarts polling from its data, so an action that unsettles the page (extract, build) polls.
  return <HubLiveInner key={hubSignature(props.hub)} {...props} />;
}

function HubLiveInner({ hub, templateLabel, tab, children }: HubLiveProps) {
  const router = useRouter();
  const { data } = useScenarioHub(hub.scenario.id, hub);
  const signature = hubSignature(data);
  const rendered = useRef(hubSignature(hub));
  useEffect(() => {
    if (signature === rendered.current) return;
    rendered.current = signature;
    router.refresh();
  }, [signature, router]);
  return (
    <div className="flex flex-col gap-stack">
      <HubHeader hub={data} templateLabel={templateLabel} handlers={HANDLERS} />
      <HubTabs
        scenarioId={data.scenario.id}
        current={tab}
        counts={{
          runs: data.runGroups.length,
          reports: data.reports.length,
          interviews: data.interviews.length,
        }}
      />
      {children}
    </div>
  );
}
