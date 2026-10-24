"use client";

import { useState } from "react";

// Contract stub: switch to "@/features/knowledge/actions" when Lane B T3.2 lands (T4.7.5 at the latest).
import { startExtractionAction } from "@/features/knowledge/stub-actions";
import {
  ScenarioWizard,
  type ScenarioWizardProps,
} from "@/features/scenarios/components/scenario-wizard";
import { SeedsStep } from "@/features/seeds/components/seeds-step";
import type { SeedDto } from "@/features/seeds/contract-stub";
import { seedSummary } from "@/features/seeds/seed-model";

type WizardClientProps = Omit<
  ScenarioWizardProps,
  "renderSeeds" | "startExtraction" | "seedSummary"
> &
  Readonly<{ initialSeeds: readonly SeedDto[] }>;

/**
 * PD-35: the only place that sees both the scenarios and the seeds features. It owns the seed list (so it survives
 * Back/Next), fills the wizard's seeds slot, and passes the knowledge feature's extraction action in as a prop.
 */
export function WizardClient({ initialSeeds, ...props }: WizardClientProps) {
  const [seeds, setSeeds] = useState(initialSeeds);
  return (
    <ScenarioWizard
      {...props}
      seedSummary={seedSummary(seeds)}
      startExtraction={startExtractionAction}
      renderSeeds={({ headingRef, scenarioId }) => (
        <SeedsStep
          headingRef={headingRef}
          scenarioId={scenarioId}
          seeds={seeds}
          onSeedsChange={setSeeds}
        />
      )}
    />
  );
}
