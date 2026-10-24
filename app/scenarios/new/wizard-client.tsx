"use client";

import { useState } from "react";

// Contract stub: switch to "@/features/knowledge/actions" when Lane B T3.2 lands (T4.7.5 at the latest).
import { startExtractionAction } from "@/features/knowledge/stub-actions";
import {
  ScenarioWizard,
  type ScenarioWizardProps,
} from "@/features/scenarios/components/scenario-wizard";

/** The seed fields the wizard summary needs (a subset of the R3 SeedDto). */
type WizardSeed = Readonly<{ id: string; wordCount: number }>;
type WizardClientProps = Omit<
  ScenarioWizardProps,
  "renderSeeds" | "startExtraction" | "seedSummary"
> &
  Readonly<{ initialSeeds: readonly WizardSeed[] }>;

/**
 * PD-35: the only place that sees both the scenarios and the seeds features. It owns the seed list (so it survives
 * Back/Next) and fills the wizard's seeds slot; the knowledge feature's extraction action is passed in as a prop.
 */
export function WizardClient({ initialSeeds, ...props }: WizardClientProps) {
  const [seeds] = useState(initialSeeds);
  const seedSummary = {
    count: seeds.length,
    words: seeds.reduce((sum, seed) => sum + seed.wordCount, 0),
  };
  return (
    <ScenarioWizard
      {...props}
      seedSummary={seedSummary}
      startExtraction={startExtractionAction}
      renderSeeds={({ headingRef }) => (
        <section aria-labelledby="wizard-step-title" className="flex flex-col gap-6">
          <h2
            id="wizard-step-title"
            ref={headingRef}
            tabIndex={-1}
            className="font-serif text-display-sm"
          >
            Seeds
          </h2>
        </section>
      )}
    />
  );
}
