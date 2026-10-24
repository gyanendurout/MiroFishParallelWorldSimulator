import type { Metadata } from "next";

import { AppShell } from "@/components/layout/app-shell";
import { tabFromParam } from "@/features/scenarios/hub-tabs-model";
import { toTemplateCardModels, templateLabel } from "@/features/scenarios/template-model";
import { SCENARIO_TEMPLATES } from "@/lib/templates";

import { HubLive } from "./hub-live";
import { HubPanel } from "./hub-panel";
import { loadHub } from "./load";

type Props = PageProps<"/scenarios/[id]">;

const one = (value: string | string[] | undefined): string | undefined =>
  Array.isArray(value) ? value[0] : value;

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  // The page itself answers 404 for a missing scenario; metadata must not race it with a second notFound().
  const title = await loadHub((await params).id).then(
    (hub) => hub.scenario.title,
    () => "Scenario",
  );
  return { title };
}

/** UI §6.3 scenario hub: header, URL tabs (PD-24), the open tab's content. */
export default async function ScenarioHubPage({ params, searchParams }: Props) {
  const { id } = await params;
  const query = await searchParams;
  const hub = await loadHub(id);
  const tab = tabFromParam(query.tab);
  const label = templateLabel(toTemplateCardModels(SCENARIO_TEMPLATES), hub.scenario.template);
  return (
    <AppShell trail={[{ label: "Scenarios", href: "/" }, { label: hub.scenario.title }]}>
      <HubLive hub={hub} templateLabel={label} tab={tab}>
        <HubPanel tab={tab} hub={hub} worldParam={one(query.world)} />
      </HubLive>
    </AppShell>
  );
}
