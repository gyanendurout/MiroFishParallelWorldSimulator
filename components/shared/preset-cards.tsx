"use client";

import { CheckIcon } from "lucide-react";
import { useId } from "react";

import { presetLine, type PresetFacts, type PresetId } from "./preset-facts";

type PresetCardsProps = Readonly<{
  presets: readonly PresetFacts[];
  value: PresetId | "custom";
  onChange: (id: PresetId) => void;
  /** Group label, e.g. "First run" (wizard) or "Preset" (New run sheet). */
  label: string;
  /** e.g. "Thorough expects 150 agents; this world has 80. The run uses 80." */
  note?: string;
}>;

const CARD =
  "relative flex cursor-pointer flex-col gap-1 rounded-lg border border-border bg-card px-4 pt-3 pb-4 shadow-sheet transition-[box-shadow,border-color] duration-(--dur-2) hover:border-border-strong hover:shadow-lift has-checked:border-primary has-checked:bg-signal-wash has-checked:shadow-[inset_0_0_0_1px_var(--primary)] has-focus-visible:outline-2 has-focus-visible:outline-offset-2 has-focus-visible:outline-ring";

/**
 * UI §11.1: three radio cards (Quick, Standard, Thorough) with agents · replicas · rounds and the typical cost band.
 * Editing a field elsewhere makes the value "custom": no card is checked and a muted line says so (PD-06: shared by
 * the wizard and the New run sheet).
 */
export function PresetCards({ presets, value, onChange, label, note }: PresetCardsProps) {
  const labelId = useId();
  const name = useId();
  return (
    <div className="flex flex-col gap-3">
      <p id={labelId} className="kicker">
        {label}
      </p>
      <div role="radiogroup" aria-labelledby={labelId} className="grid gap-3 sm:grid-cols-3">
        {presets.map((preset) => (
          <label key={preset.id} className={CARD}>
            <input
              type="radio"
              name={name}
              value={preset.id}
              checked={value === preset.id}
              onChange={() => onChange(preset.id)}
              className="sr-only"
            />
            {value === preset.id ? (
              <CheckIcon aria-hidden className="absolute top-3 right-3 size-4 text-signal-ink" />
            ) : null}
            <span className="font-semibold">{preset.label}</span>
            <span className="readout text-sm text-ink-2">{presetLine(preset)}</span>
            <span className="readout text-sm text-muted-foreground">{preset.costBand}</span>
          </label>
        ))}
      </div>
      {value === "custom" ? (
        <p className="text-sm text-muted-foreground">Custom: you changed the preset’s settings.</p>
      ) : null}
      {note ? <p className="text-sm text-warning-ink">{note}</p> : null}
    </div>
  );
}
