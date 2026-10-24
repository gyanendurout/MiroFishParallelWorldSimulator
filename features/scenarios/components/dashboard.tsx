import { PlusIcon } from "lucide-react";
import Link from "next/link";
import type { ReactNode } from "react";

import { PageHeader } from "@/components/layout/page-header";
import { EmptyState } from "@/components/shared/empty-state";
import { buttonVariants } from "@/components/ui/button-variants";

import type { ScenarioSummaryDto } from "@/lib/engine/schemas/dto";
import { templateLabel, type TemplateCardModel } from "../template-model";
import {
  dashboardStats,
  isScenarioRunning,
  orderDashboard,
  toScenarioCardModel,
  type ScenarioCardModel,
} from "../view-models";
import { RefreshWhileRunning } from "./refresh-while-running";
import { ScenarioCard } from "./scenario-card";
import { ScenarioCardMenu } from "./scenario-card-menu";
import { TemplateGallery } from "./template-gallery";

type DashboardProps = Readonly<{
  summaries: readonly ScenarioSummaryDto[];
  templates: readonly TemplateCardModel[];
  now: number;
  /** Slot: the example strip needs another feature's actions, so app/ composes it (PD-35). */
  examples?: ReactNode;
}>;

const REFRESH_MS = 3_000;

function NewScenarioLink() {
  return (
    <Link href="/scenarios/new" className={buttonVariants({ variant: "primary" })}>
      <PlusIcon aria-hidden />
      New scenario
    </Link>
  );
}

function ScenarioGrid({ cards }: { readonly cards: readonly ScenarioCardModel[] }) {
  return (
    <section
      aria-label="Your scenarios"
      className="grid gap-6 md:grid-cols-2 xl:grid-cols-3 xl:gap-8"
    >
      {cards.map((card, index) => (
        <ScenarioCard
          key={card.id}
          model={card}
          index={index + 1}
          featured={index === 0}
          menu={<ScenarioCardMenu id={card.id} title={card.title} question={card.question} />}
        />
      ))}
    </section>
  );
}

/**
 * UI §6.1: kicker → serif line → readout stats → bento grid (the running or most recent scenario is featured) →
 * templates. Empty: one serif line, one sentence, New scenario, templates directly under it.
 */
export function Dashboard({ summaries, templates, now, examples }: DashboardProps) {
  const { featured, others } = orderDashboard(summaries);
  const cards = [featured, ...others].flatMap((summary) =>
    summary
      ? [
          toScenarioCardModel(summary, {
            now,
            templateLabel: templateLabel(templates, summary.template),
          }),
        ]
      : [],
  );
  return (
    <div className="flex flex-col gap-stack">
      <PageHeader
        kicker={<span className="kicker">Your scenarios</span>}
        title="Ask the world a question."
        meta={summaries.length ? [dashboardStats(summaries)] : undefined}
        actions={<NewScenarioLink />}
      />
      {cards.length === 0 ? (
        <EmptyState
          title="Nothing simulated yet."
          body="Start with a question about a launch, a price, a message or a moment you're worried about. A first run takes about 10 minutes and a few dollars."
        />
      ) : (
        <ScenarioGrid cards={cards} />
      )}
      <div className={cards.length ? "mt-section" : undefined}>
        <TemplateGallery templates={templates} />
      </div>
      {examples ? <div className="mt-section">{examples}</div> : null}
      <RefreshWhileRunning active={summaries.some(isScenarioRunning)} intervalMs={REFRESH_MS} />
    </div>
  );
}
