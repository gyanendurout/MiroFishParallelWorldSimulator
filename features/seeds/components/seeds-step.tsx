"use client";

import { useState, type RefObject } from "react";

import { notify } from "@/components/shared/notify";

import type { SeedDto } from "../contract-stub";
import type { RejectedFile } from "../seed-model";
// Contract stub: switch to "../actions" when Lane B T3.2 lands (T4.7.5 at the latest).
import { deleteSeedAction } from "../stub-actions";
import { SeedDropzone } from "./seed-dropzone";
import { SeedList } from "./seed-list";

/** Declared here with the same fields as the wizard's slot props: features never import each other (PD-35). */
type SeedsStepProps = Readonly<{
  headingRef: RefObject<HTMLHeadingElement | null>;
  scenarioId: string;
  seeds: readonly SeedDto[];
  onSeedsChange: (seeds: readonly SeedDto[]) => void;
}>;

/** UI §6.2 step 2: optional seeds, read now and stored as text; the list lifts every change to the wizard. */
export function SeedsStep({ headingRef, scenarioId, seeds, onSeedsChange }: SeedsStepProps) {
  const [reading, setReading] = useState<readonly string[]>([]);
  const [failures, setFailures] = useState<readonly RejectedFile[]>([]);
  const remove = async (seedId: string) => {
    const result = await deleteSeedAction(seedId);
    if (!result.ok) return notify.error(result.error.message);
    onSeedsChange(seeds.filter((seed) => seed.id !== seedId));
    notify.success("Seed removed.");
  };
  return (
    <section aria-labelledby="wizard-step-title" className="flex flex-col gap-6">
      <div className="flex flex-col gap-2">
        <h2
          id="wizard-step-title"
          ref={headingRef}
          tabIndex={-1}
          className="font-serif text-display-sm"
        >
          Seeds
        </h2>
        <p className="max-w-measure text-ink-2">
          Optional. Add documents, links or notes; each is read now and stored as text.
        </p>
      </div>
      <SeedDropzone
        scenarioId={scenarioId}
        onAdded={(added) => onSeedsChange([...seeds, ...added])}
        onRejected={(rejected) => setFailures((current) => [...current, ...rejected])}
        onUploading={setReading}
      />
      <SeedList
        seeds={seeds}
        reading={reading}
        failures={failures}
        onRemove={remove}
        onDismissFailure={(name) =>
          setFailures((current) => current.filter((f) => f.name !== name))
        }
      />
    </section>
  );
}
