"use client";

import { useId } from "react";

import { Slider } from "@/components/ui/slider";
import { formatUsd } from "@/lib/utils/format";

import { replicaNote } from "../run-setup-model";
import type { RunEstimate } from "./use-run-estimate";

const MIN_REPLICAS = 1;
const MAX_REPLICAS = 7;

function estimateLine(state: RunEstimate): string {
  if (state.error) return state.error.message;
  if (!state.estimate) return "Estimating…";
  return `≈ ${formatUsd(state.estimate.usd.group)} · ~${Math.max(1, Math.round(state.estimate.wallClockMinutes))} min`;
}

type SliderProps = Readonly<{ replicas: number; onChange: (replicas: number) => void; estimate: RunEstimate }>;

/** Replicas 1–7 with the live estimate beside it (FR-REP-01, FR-COST-04). */
export function ReplicaSlider({ replicas, onChange, estimate }: SliderProps) {
  const labelId = useId();
  const note = replicaNote(replicas);
  return (
    <div className="flex flex-col gap-2">
      <div className="flex items-baseline justify-between gap-3">
        <span id={labelId} className="text-sm font-medium">
          Replicas: <span className="readout">{replicas}</span>
        </span>
        <span aria-live="polite" className={estimate.error ? "readout text-sm text-destructive" : estimate.loading ? "readout text-sm opacity-60" : "readout text-sm"}>
          {estimateLine(estimate)}
        </span>
      </div>
      <Slider
        aria-labelledby={labelId}
        min={MIN_REPLICAS}
        max={MAX_REPLICAS}
        step={1}
        value={replicas}
        onValueChange={(value) => onChange(Array.isArray(value) ? (value[0] ?? replicas) : value)}
      />
      {note ? <p className="text-sm text-warning-ink">{note}</p> : null}
      {estimate.warnings.filter((w) => !w.includes("replicas below")).map((w) => (
        <p key={w} className="text-sm text-warning-ink">
          {w}
        </p>
      ))}
    </div>
  );
}
