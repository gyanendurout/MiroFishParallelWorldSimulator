"use client";

import { useId } from "react";

import { SegmentChip } from "@/components/shared/segment-chip";
import { Input } from "@/components/ui/input";

import type { SegmentInfoDto } from "../contract-stub";
import type { PanelSelection } from "../panel-model";

const MAX_SELECTED = 300;

type AudienceFieldProps = Readonly<{
  selection: PanelSelection;
  segments: readonly SegmentInfoDto[];
  totalAgents: number;
  onChange: (selection: PanelSelection) => void;
}>;

/** FR-INT-03: all agents, per-segment quotas or a random sample (native radios, PD-27). The replica comes from the header. */
export function AudienceField({ selection, segments, totalAgents, onChange }: AudienceFieldProps) {
  const name = useId();
  const kInput = useId();
  const choose = (mode: PanelSelection["mode"]) => {
    if (mode === "all") onChange({ mode: "all" });
    else if (mode === "quota") {
      onChange({ mode: "quota", perSegment: Object.fromEntries(segments.map((segment) => [segment.id, segment.agents])) });
    } else onChange({ mode: "random", k: Math.min(MAX_SELECTED, totalAgents) });
  };
  const radio = (mode: PanelSelection["mode"], label: string) => (
    <label className="flex min-h-8 items-center gap-2 pointer-coarse:min-h-11">
      <input type="radio" name={name} checked={selection.mode === mode} onChange={() => choose(mode)} className="size-4 accent-primary" />
      {label}
    </label>
  );
  return (
    <fieldset className="flex flex-col gap-2">
      <legend className="mb-1 text-sm font-medium">Who answers</legend>
      {radio("all", `All agents (${totalAgents})`)}
      {radio("quota", "Per segment")}
      {selection.mode === "quota" ? (
        <ul className="ml-6 flex flex-col gap-2">
          {segments.map((segment) => {
            const id = `${name}-${segment.id}`;
            return (
              <li key={segment.id} className="flex items-center gap-3">
                <label htmlFor={id} className="flex-1"><SegmentChip name={segment.name} slot={segment.slot} /></label>
                <Input
                  id={id}
                  type="number"
                  min={0}
                  max={segment.agents}
                  className="w-24"
                  value={selection.perSegment[segment.id] ?? 0}
                  onChange={(event) =>
                    onChange({ mode: "quota", perSegment: { ...selection.perSegment, [segment.id]: clamp(Number(event.target.value), 0, segment.agents) } })
                  }
                />
                <span className="readout text-xs text-muted-foreground">of {segment.agents}</span>
              </li>
            );
          })}
        </ul>
      ) : null}
      {radio("random", "Random sample")}
      {selection.mode === "random" ? (
        <div className="ml-6 flex items-center gap-3">
          <label htmlFor={kInput} className="text-sm">Agents (1–{MAX_SELECTED})</label>
          <Input
            id={kInput}
            type="number"
            min={1}
            max={MAX_SELECTED}
            className="w-24"
            value={selection.k}
            onChange={(event) => onChange({ mode: "random", k: clamp(Number(event.target.value), 1, MAX_SELECTED) })}
          />
        </div>
      ) : null}
    </fieldset>
  );
}

const clamp = (value: number, min: number, max: number): number =>
  Number.isFinite(value) ? Math.min(max, Math.max(min, Math.round(value))) : min;
