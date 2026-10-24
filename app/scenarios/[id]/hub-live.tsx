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
 * server-rendered tab content refreshes once (API §1.4). Only the head is keyed, so a refresh never remounts the tab
 * content (open sheets, filters and selections survive).
 */
export function HubLive({ hub, templateLabel, tab, children }: HubLiveProps) {
  return (
    <div className="flex flex-col gap-stack">
      {/* A fresh server render restarts polling from its data, so an action that unsettles the page polls. */}
      <HubLiveHead key={hubSignature(hub)} hub={hub} templateLabel={templateLabel} tab={tab} />
      {children}
    </div>
  );
}

type HeadProps = Readonly<{ hub: ScenarioHubDto; templateLabel: string; tab: HubTab }>;

function HubLiveHead({ hub, templateLabel, tab }: HeadProps) {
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
    <>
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
    </>
  );
}
