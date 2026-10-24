import type { Metadata } from "next";
import { notFound } from "next/navigation";

import { AppShell } from "@/components/layout/app-shell";
import { presetFacts } from "@/components/shared/preset-facts";
// Contract stub (plan §0.3): switch to "@/features/scenarios/queries" when Lane B T3.2 lands (T4.7.5 at the latest).
import { getScenarioHub, type ScenarioHubStub } from "@/features/scenarios/stub-queries";
import { toTemplateCardModels } from "@/features/scenarios/template-model";
import {
  initialWizardState,
  stateFromScenario,
  stepFromParam,
} from "@/features/scenarios/wizard-model";
import {
  DEFAULT_LIBRARY_SHARES,
  EXAMPLES,
  RUN_PRESETS,
  SCENARIO_TEMPLATES,
  SEGMENT_LIBRARY,
} from "@/lib/templates";
import { isAppError } from "@/lib/utils/errors";

import { WizardClient } from "./wizard-client";

export const metadata: Metadata = { title: "New scenario" };

type Params = Readonly<{ template?: string; draft?: string; step?: string }>;

const one = (value: string | string[] | undefined): string | undefined =>
  Array.isArray(value) ? value[0] : value;

async function loadDraft(id: string): Promise<ScenarioHubStub> {
  try {
    return await getScenarioHub(id);
  } catch (error) {
    if (isAppError(error) && error.code === "NOT_FOUND") notFound();
    throw error;
  }
}

/** UI §6.2 wizard. `?template=` preselects a template; `?draft=&step=` restores a saved draft (PD-24). */
export default async function NewScenarioPage({ searchParams }: PageProps<"/scenarios/new">) {
  const raw = await searchParams;
  const params: Params = {
    template: one(raw.template),
    draft: one(raw.draft),
    step: one(raw.step),
  };
  const hub = params.draft ? await loadDraft(params.draft) : null;
  const templates = toTemplateCardModels(SCENARIO_TEMPLATES);
  const known = templates.some((template) => template.id === params.template);
  const initial = hub
    ? stateFromScenario(hub.scenario, stepFromParam(params.step))
    : initialWizardState({
        template: known ? (params.template ?? "") : "",
        libraryShares: DEFAULT_LIBRARY_SHARES,
      });
  return (
    <AppShell trail={[{ label: "Scenarios", href: "/" }, { label: "New scenario" }]}>
      <h1 className="sr-only">New scenario</h1>
      <WizardClient
        initial={initial}
        restoredAt={hub?.scenario.updatedAt ?? null}
        templates={templates}
        presets={presetFacts(RUN_PRESETS)}
        library={SEGMENT_LIBRARY.map((segment) => ({
          id: segment.id,
          name: segment.name,
          defaultShare: DEFAULT_LIBRARY_SHARES[segment.id],
        }))}
        examples={EXAMPLES.map((example) => example.question)}
        seed={hub?.scenario.seed ?? null}
        initialSeeds={hub?.seeds ?? []}
      />
    </AppShell>
  );
}
