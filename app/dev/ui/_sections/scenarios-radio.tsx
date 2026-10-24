"use client";

import { useState } from "react";

import { SegmentBarEditor } from "@/components/charts/segment-bar-editor";
import { PresetCards } from "@/components/shared/preset-cards";
import type { PresetFacts, PresetId } from "@/components/shared/preset-facts";
import { TemplateCard } from "@/features/scenarios/components/template-card";
import type { TemplateCardModel } from "@/features/scenarios/template-model";

/** Radio template cards need a change handler, so this specimen is a client component. */
export function TemplateRadioSpecimen({
  templates,
}: {
  readonly templates: readonly TemplateCardModel[];
}) {
  const [selected, setSelected] = useState(templates[0]?.id ?? "");
  return (
    <div
      role="radiogroup"
      aria-label="Template (gallery)"
      className="grid w-full gap-4 md:grid-cols-2"
    >
      {templates.map((template) => (
        <TemplateCard
          key={template.id}
          model={template}
          mode="radio"
          checked={selected === template.id}
          onSelect={setSelected}
        />
      ))}
    </div>
  );
}

export function PresetCardsSpecimen({ presets }: { readonly presets: readonly PresetFacts[] }) {
  const [value, setValue] = useState<PresetId | "custom">("standard");
  return (
    <div className="flex w-full flex-col gap-6">
      <PresetCards
        presets={presets}
        value={value}
        onChange={setValue}
        label="First run (gallery)"
      />
      <PresetCards
        presets={presets}
        value="custom"
        onChange={() => undefined}
        label="Preset (custom, with a size note)"
        note="Thorough expects 150 agents; this world has 80. The run uses 80."
      />
    </div>
  );
}

const SEGMENTS = [
  { key: "club", name: "Club players", share: 34, slot: 1 },
  { key: "rec", name: "Recreational", share: 28, slot: 2 },
  { key: "coach", name: "Coaches", share: 14, slot: 3 },
  { key: "value", name: "Value seekers", share: 24, slot: 4 },
];

export function SegmentEditorSpecimen() {
  const [shares, setShares] = useState(SEGMENTS.map((segment) => segment.share));
  const segments = SEGMENTS.map((segment, index) => ({ ...segment, share: shares[index] ?? 0 }));
  return (
    <div className="w-full max-w-[40rem]">
      <SegmentBarEditor segments={segments} onChange={setShares} label="Segment shares (gallery)" />
    </div>
  );
}
