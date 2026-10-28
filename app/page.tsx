import { tryExampleAction } from "@/app/actions/examples";
import { PageShell } from "@/app/_chrome/page-shell";
import { presetFacts } from "@/components/shared/preset-facts";
import { Dashboard } from "@/features/scenarios/components/dashboard";
import { ExampleStrip, type ExampleCard } from "@/features/scenarios/components/example-strip";
import { loadExamplesAction, resetExampleAction } from "@/features/scenarios/actions";
import { listScenarios } from "@/features/scenarios/queries";
import { ListScenariosQuery } from "@/features/scenarios/schemas";
import { templateLabel, toTemplateCardModels } from "@/features/scenarios/template-model";
import { getEnv } from "@/lib/config/env";
import { EXAMPLES, RUN_PRESETS, SCENARIO_TEMPLATES } from "@/lib/templates";
import { systemClock } from "@/lib/utils/clock";

/** The example action's `after()` pipeline is bounded by this route budget (API.md section 10). */
export const maxDuration = 300;

const DASHBOARD_LIMIT = 100;
const EXAMPLE_RUN_GROUPS = 4;

/** UI §6.1 scenario dashboard (PD-30: the page composes the Lane B query itself). */
export default async function DashboardPage() {
  const { items } = await listScenarios(ListScenariosQuery.parse({ limit: DASHBOARD_LIMIT }));
  const env = getEnv();

  const now = systemClock.now().getTime();
  const templates = toTemplateCardModels(SCENARIO_TEMPLATES);
  const standard = presetFacts(RUN_PRESETS).find((preset) => preset.id === "standard");
  const cards: ExampleCard[] = EXAMPLES.map((example) => ({
    key: example.key,
    title: example.title,
    question: example.question,
    templateLabel: templateLabel(templates, example.template),
    costBand: `${standard?.costBand ?? "a few dollars"} × ${EXAMPLE_RUN_GROUPS} runs`,
    scenarioId: items.find((item) => item.exampleKey === example.key)?.id ?? null,
  }));
  return (
    <PageShell trail={[]}>
      <Dashboard
        summaries={items}
        templates={templates}
        now={now}
        examples={
          <ExampleStrip
            examples={cards}
            isLive={env.AI_PROVIDER !== "mock"}
            handlers={{
              tryExample: tryExampleAction,
              loadExamples: loadExamplesAction,
              resetExample: resetExampleAction,
            }}
          />
        }
      />
    </PageShell>
  );
}
