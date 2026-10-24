"use client";

import { useId, type Dispatch, type RefObject } from "react";

import { SegmentBarEditor } from "@/components/charts/segment-bar-editor";
import { PresetCards } from "@/components/shared/preset-cards";
import type { PresetFacts } from "@/components/shared/preset-facts";

import {
  POPULATION,
  type SegmentSource,
  type WizardAction,
  type WizardState,
} from "../wizard-model";
import { starterSegments, UserSegmentsEditor } from "./user-segments-editor";

export type LibrarySegmentOption = Readonly<{ id: string; name: string; defaultShare: number }>;

type PopulationStepProps = Readonly<{
  headingRef: RefObject<HTMLHeadingElement | null>;
  state: WizardState;
  dispatch: Dispatch<WizardAction>;
  presets: readonly PresetFacts[];
  library: readonly LibrarySegmentOption[];
  seed: number | null;
}>;

function WorldSize({ state, dispatch }: Pick<PopulationStepProps, "state" | "dispatch">) {
  const id = useId();
  return (
    <div className="flex flex-col gap-2">
      <div className="flex items-baseline justify-between gap-3">
        <label htmlFor={id} className="text-md font-semibold">
          World size
        </label>
        <output htmlFor={id} className="readout text-md">
          {state.populationSize} agents
        </output>
      </div>
      <input
        id={id}
        type="range"
        min={POPULATION.min}
        max={POPULATION.max}
        step={POPULATION.step}
        value={state.populationSize}
        aria-valuetext={`${state.populationSize} agents`}
        onChange={(event) =>
          dispatch({ type: "populationSize", value: Number(event.target.value) })
        }
        className="h-6 w-full cursor-pointer accent-(--foreground) pointer-coarse:h-11"
      />
      <p className="flex justify-between readout text-xs text-muted-foreground">
        <span>{POPULATION.min}</span>
        <span>{POPULATION.max}</span>
      </p>
    </div>
  );
}

const SOURCES: readonly Readonly<{ value: SegmentSource; label: string; hint: string }>[] = [
  {
    value: "seeds",
    label: "Let the simulator propose segments (recommended)",
    hint: "Read from your seeds and the question when the world is built.",
  },
  {
    value: "library",
    label: "Pickleball buyers library · 8 segments",
    hint: "Start from tested segments and adjust the mix.",
  },
  {
    value: "user",
    label: "Define my own",
    hint: "4–8 segments with a name, a share and who they are.",
  },
];

type SourceProps = Readonly<{ state: WizardState; onSelect: (source: SegmentSource) => void }>;

function SourceRadios({ state, onSelect }: SourceProps) {
  const name = useId();
  return (
    <div className="flex flex-col gap-2">
      {SOURCES.map((source) => (
        <label
          key={source.value}
          className="flex cursor-pointer items-start gap-3 rounded-md border border-transparent px-3 py-2 has-checked:border-border has-checked:bg-card"
        >
          <input
            type="radio"
            name={name}
            value={source.value}
            checked={state.segmentSource === source.value}
            onChange={() => onSelect(source.value)}
            className="mt-1 size-4 shrink-0 accent-(--primary)"
          />
          <span className="flex flex-col">
            <span className="font-medium">{source.label}</span>
            <span className="text-sm text-muted-foreground">{source.hint}</span>
          </span>
        </label>
      ))}
    </div>
  );
}

type LibraryProps = Pick<PopulationStepProps, "state" | "dispatch" | "library">;

function LibraryEditor({ state, dispatch, library }: LibraryProps) {
  const segments = library.map((option, index) => ({
    key: option.id,
    name: option.name,
    share: state.libraryShares[option.id] ?? option.defaultShare,
    slot: index + 1,
  }));
  const onChange = (shares: number[]) =>
    dispatch({
      type: "libraryShares",
      value: Object.fromEntries(library.map((option, index) => [option.id, shares[index] ?? 0])),
    });
  return (
    <SegmentBarEditor label="Library segment shares" segments={segments} onChange={onChange} />
  );
}

/** Choosing a source fills in what it needs: library defaults, or four starter rows for own segments. */
function selectSource({ state, dispatch, library }: LibraryProps, source: SegmentSource): void {
  dispatch({ type: "segmentSource", value: source });
  if (source === "library" && Object.keys(state.libraryShares).length === 0) {
    const defaults = Object.fromEntries(library.map((option) => [option.id, option.defaultShare]));
    dispatch({ type: "libraryShares", value: defaults });
  }
  if (source === "user" && state.userSegments.length === 0) {
    dispatch({ type: "userSegments", value: starterSegments() });
  }
}

function SegmentsFieldset(props: LibraryProps) {
  const { state, dispatch } = props;
  return (
    <fieldset className="flex flex-col gap-4">
      <legend className="pb-2 kicker">Segments</legend>
      <SourceRadios state={state} onSelect={(source) => selectSource(props, source)} />
      {state.segmentSource === "library" ? <LibraryEditor {...props} /> : null}
      {state.segmentSource === "user" ? (
        <UserSegmentsEditor
          segments={state.userSegments}
          onChange={(value) => dispatch({ type: "userSegments", value })}
        />
      ) : null}
    </fieldset>
  );
}

/** UI §6.2 step 3 / §11.1: first-run preset, world size 20–300, segment source, and the read-only seed (G6). */
export function WizardStepPopulation(props: PopulationStepProps) {
  const { headingRef, state, dispatch, seed } = props;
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
      <PresetCards
        presets={props.presets}
        value={state.preset}
        onChange={(id) => dispatch({ type: "preset", value: id })}
        label="First run"
      />
      <WorldSize state={state} dispatch={dispatch} />
      <SegmentsFieldset state={state} dispatch={dispatch} library={props.library} />
      <details className="rounded-md border border-border bg-card px-4 py-2">
        <summary className="min-h-8 cursor-pointer text-sm font-medium">Advanced</summary>
        <p className="pt-2 pb-1 readout text-sm text-ink-2">
          {seed === null ? "Seed assigned when the draft is saved" : `Seed ${seed}`} · change it per
          run as the base seed
        </p>
      </details>
    </section>
  );
}
