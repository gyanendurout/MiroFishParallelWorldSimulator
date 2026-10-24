"use client";

import { useState } from "react";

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
