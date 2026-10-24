"use client";

import type { Dispatch, RefObject } from "react";

import type { PresetFacts } from "@/components/shared/preset-facts";

import type { WizardAction, WizardState } from "../wizard-model";

export type LibrarySegmentOption = Readonly<{ id: string; name: string; defaultShare: number }>;

type PopulationStepProps = Readonly<{
  headingRef: RefObject<HTMLHeadingElement | null>;
  state: WizardState;
  dispatch: Dispatch<WizardAction>;
  presets: readonly PresetFacts[];
  library: readonly LibrarySegmentOption[];
  seed: number | null;
}>;

/** UI §6.2 step 3 (built out in T4.2.10). */
export function WizardStepPopulation({ headingRef }: PopulationStepProps) {
  return (
    <section aria-labelledby="wizard-step-title" className="flex flex-col gap-8">
      <h2
        id="wizard-step-title"
        ref={headingRef}
        tabIndex={-1}
        className="font-serif text-display-sm"
      >
        Population
      </h2>
    </section>
  );
}
