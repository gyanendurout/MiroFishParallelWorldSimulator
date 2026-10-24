import { ScenarioCard } from "@/features/scenarios/components/scenario-card";
import { ScenarioCardMenu } from "@/features/scenarios/components/scenario-card-menu";
import { TemplateGallery } from "@/features/scenarios/components/template-gallery";
import { dashboardFixture, FIXTURE_NOW } from "@/features/scenarios/fixtures";
import { templateLabel, toTemplateCardModels } from "@/features/scenarios/template-model";
import { orderDashboard, toScenarioCardModel } from "@/features/scenarios/view-models";
import { SCENARIO_TEMPLATES } from "@/lib/templates";

import { TemplateRadioSpecimen } from "./scenarios-radio";
import { Specimen } from "./specimen";

const RADIO_SPECIMENS = 2;

/** Scenario and template cards (T4.2.4): the bento order of the dashboard, every status, link and radio templates. */
export function ScenariosSection() {
  const templates = toTemplateCardModels(SCENARIO_TEMPLATES);
  const { featured, others } = orderDashboard(dashboardFixture);
  const cards = [featured, ...others].flatMap((summary) =>
    summary
      ? [
          toScenarioCardModel(summary, {
            now: FIXTURE_NOW,
            templateLabel: templateLabel(templates, summary.template),
          }),
        ]
      : [],
  );
  return (
    <>
      <Specimen
        name="Scenario cards"
        note="Featured (running or most recent) spans two columns; draft, complete and failed below."
        className="block"
      >
        <div className="grid gap-6 md:grid-cols-2 xl:grid-cols-3">
          {cards.map((card, index) => (
            <ScenarioCard
              key={card.id}
              model={card}
              index={index + 1}
              featured={index === 0}
              menu={<ScenarioCardMenu id={card.id} title={card.title} question={card.question} />}
            />
          ))}
        </div>
      </Specimen>
      <Specimen
        name="Template cards · radio"
        note="Wizard step 1: selected = signal border, wash and check."
        className="block"
      >
        <TemplateRadioSpecimen templates={templates.slice(0, RADIO_SPECIMENS)} />
      </Specimen>
      <Specimen
        name="Template gallery"
        note="Dashboard: link cards with default-event chips."
        className="block"
      >
        <TemplateGallery templates={templates} />
      </Specimen>
    </>
  );
}
