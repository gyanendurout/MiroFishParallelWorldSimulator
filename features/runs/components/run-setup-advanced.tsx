"use client";

import { Input } from "@/components/ui/input";
import { Switch } from "@/components/ui/switch";

import type { EventVariables, RunSetupForm } from "../run-setup-model";

const SEED_PREVIEW = 3;
const MIN_ACTIVE = 5;
const MAX_ACTIVE = 120;
const MAX_REPLICA_COST = 2;

type SectionProps = Readonly<{
  form: RunSetupForm;
  patch: (change: Partial<RunSetupForm>) => void;
}>;

/** Editable world variables of the variant (e.g. `price`); a cloned variant highlights what it varies (UI §11.5). */
export function RunVariables({
  variables,
  onChange,
}: Readonly<{ variables: EventVariables; onChange: (variables: EventVariables) => void }>) {
  const entries = Object.entries(variables);
  if (entries.length === 0) return null;
  return (
    <section aria-labelledby="variables-heading" className="flex flex-col gap-2">
      <h3 id="variables-heading" className="kicker">
        Variables
      </h3>
      {entries.map(([name, value]) => (
        <label key={name} className="flex flex-col gap-1 text-sm font-medium">
          {name}
          <Input
            value={String(value)}
            type={typeof value === "number" ? "number" : "text"}
            className="w-40 bg-signal-wash"
            onChange={(event) =>
              onChange({
                ...variables,
                [name]: typeof value === "number" ? Number(event.target.value) : event.target.value,
              })
            }
          />
        </label>
      ))}
    </section>
  );
}

/** Per-round activity, cost cap, base seed, pairing and the auto-report switch. */
export function AdvancedSection({ form, patch }: SectionProps) {
  const seeds = Array.from({ length: Math.min(SEED_PREVIEW, form.replicas) }, (_, i) => form.baseSeed + i);
  return (
    <details className="group rounded-md border border-border p-3">
      <summary className="cursor-pointer text-sm font-medium">Advanced</summary>
      <div className="mt-3 flex flex-col gap-3">
        <label className="flex flex-col gap-1 text-sm font-medium">
          Max active agents per round
          <Input type="number" min={MIN_ACTIVE} max={MAX_ACTIVE} value={form.maxActivePerRound} onChange={(e) => patch({ maxActivePerRound: Number(e.target.value) })} className="w-28" />
        </label>
        <label className="flex flex-col gap-1 text-sm font-medium">
          Per-replica cost cap (USD)
          <Input type="number" min={0.1} max={MAX_REPLICA_COST} step={0.1} value={form.maxCostUsd} onChange={(e) => patch({ maxCostUsd: Number(e.target.value) })} className="w-28" />
        </label>
        <label className="flex flex-col gap-1 text-sm font-medium">
          Base seed
          <Input type="number" min={0} value={form.baseSeed} onChange={(e) => patch({ baseSeed: Number(e.target.value) })} className="w-36" />
          <span className="readout text-xs font-normal text-muted-foreground">
            Replica seeds {seeds.join(" · ")}
            {form.replicas > SEED_PREVIEW ? " …" : ""}
          </span>
        </label>
        <label className="flex items-center gap-2 text-sm">
          <Switch checked={form.paired} onCheckedChange={(paired) => patch({ paired })} aria-label="Pair with the other runs" />
          Pair with the other runs (same base seed {form.baseSeed}), recommended
        </label>
        {form.paired ? null : <p className="text-sm text-warning-ink">Comparisons with other runs will be unpaired.</p>}
        <label className="flex items-center gap-2 text-sm">
          <Switch checked={form.autoReport} onCheckedChange={(autoReport) => patch({ autoReport })} aria-label="Write a report when the run completes" />
          Write a report when the run completes
        </label>
      </div>
    </details>
  );
}
