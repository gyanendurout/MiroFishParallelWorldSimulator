"use client";

import { ChevronDownIcon, TriangleAlertIcon } from "lucide-react";
import type { ReactNode } from "react";

import { presetLine, type PresetFacts } from "@/components/shared/preset-facts";
import { formatCount } from "@/lib/utils/format";

import { templateLabel, type TemplateCardModel } from "../template-model";
import type { WizardState } from "../wizard-model";

export type SeedSummary = Readonly<{ count: number; words: number }>;

type SummaryProps = Readonly<{
  state: WizardState;
  templates: readonly TemplateCardModel[];
  presets: readonly PresetFacts[];
  seeds: SeedSummary;
}>;

const STANDARD: PresetFacts["id"] = "standard";

function presetFor(state: WizardState, presets: readonly PresetFacts[]): PresetFacts | undefined {
  const id = state.preset === "custom" ? STANDARD : state.preset;
  return presets.find((preset) => preset.id === id);
}

/** Typical cost of the chosen preset (G8: no estimate before a world exists). */
export function costBandFor(state: WizardState, presets: readonly PresetFacts[]): string {
  return presetFor(state, presets)?.costBand ?? "—";
}

function Row({ label, children }: { readonly label: string; readonly children: ReactNode }) {
  return (
    <div className="grid grid-cols-[5.5rem_minmax(0,1fr)] gap-3 border-t border-border py-2.5 first:border-t-0">
      <dt className="text-sm text-muted-foreground">{label}</dt>
      <dd className="min-w-0 text-sm">{children}</dd>
    </div>
  );
}

function SeedsLine({ seeds, step }: { readonly seeds: SeedSummary; readonly step: number }) {
  const text =
    seeds.count === 0
      ? "—"
      : `${seeds.count} · ${formatCount(seeds.words)} ${seeds.words === 1 ? "word" : "words"}`;
  return (
    <>
      <span className="readout">{text}</span>
      {seeds.count === 0 && step >= 1 ? (
        <span className="mt-2 flex gap-1.5 rounded-md bg-warning-wash p-2 text-xs text-warning-ink">
          <TriangleAlertIcon aria-hidden className="size-3.5 shrink-0 translate-y-0.5" />
          No seeds: the world will rely on general knowledge.
        </span>
      ) : null}
    </>
  );
}

function SummaryList({ state, templates, presets, seeds }: SummaryProps) {
  const preset = presetFor(state, presets);
  const presetName = state.preset === "custom" ? "Custom" : (preset?.label ?? "—");
  return (
    <dl className="flex flex-col">
      <Row label="Question">
        <span title={state.question} className="line-clamp-3 font-serif text-md">
          {state.question.trim() || "—"}
        </span>
      </Row>
      <Row label="Template">{state.template ? templateLabel(templates, state.template) : "—"}</Row>
      <Row label="Seeds">
        <SeedsLine seeds={seeds} step={state.step} />
      </Row>
      <Row label="Agents">
        <span className="readout">
          {state.populationSize} · {presetName}
          {preset ? ` · ${preset.replicas}× · ${preset.rounds} rd` : ""}
        </span>
      </Row>
      <Row label="First run">
        <span className="readout">{costBandFor(state, presets)}</span>
        <span className="block text-xs text-muted-foreground">
          typical for {preset ? presetLine(preset) : "this preset"}; the run sheet estimates exactly
        </span>
      </Row>
    </dl>
  );
}

/** UI §6.2: a sticky paper sheet beside the form from 1024 px; below it a disclosure above the sticky footer. */
export function WizardSummary(props: SummaryProps) {
  return (
    <>
      <aside
        aria-labelledby="wizard-summary-title"
        className="hidden self-start rounded-lg border border-border bg-card px-5 pt-4 pb-3 shadow-sheet lg:sticky lg:top-20 lg:block"
      >
        <h2 id="wizard-summary-title" className="pb-2 kicker">
          This scenario
        </h2>
        <SummaryList {...props} />
      </aside>
      <details className="group rounded-lg border border-border bg-card px-4 shadow-sheet lg:hidden">
        <summary className="flex min-h-11 cursor-pointer list-none items-center justify-between gap-3 [&::-webkit-details-marker]:hidden">
          <span className="text-sm font-semibold">
            Summary ·{" "}
            <span className="readout font-normal">{costBandFor(props.state, props.presets)}</span>
          </span>
          <ChevronDownIcon
            aria-hidden
            className="size-4 transition-transform duration-(--dur-2) group-open:rotate-180"
          />
        </summary>
        <div className="pb-3">
          <SummaryList {...props} />
        </div>
      </details>
    </>
  );
}
