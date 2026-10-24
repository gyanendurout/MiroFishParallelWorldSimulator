"use client";

import { useReducer, useRef, useState, type Dispatch, type ReactNode, type RefObject } from "react";

import { ErrorState } from "@/components/shared/error-state";
import type { PresetFacts } from "@/components/shared/preset-facts";
import { Stepper } from "@/components/shared/stepper";
import { formatClockTime } from "@/lib/utils/format";

import type { TemplateCardModel } from "../template-model";
import {
  nextBlocker,
  WIZARD_STEPS,
  wizardReducer,
  type WizardAction,
  type WizardState,
} from "../wizard-model";
import { useAutosave } from "./use-autosave";
import { useWizardFlow, type StartExtraction } from "./use-wizard-flow";
import { WizardFooter } from "./wizard-footer";
import { WizardStepPopulation, type LibrarySegmentOption } from "./wizard-step-population";
import { WizardStepQuestion } from "./wizard-step-question";
import { WizardSummary, type SeedSummary } from "./wizard-summary";

/** What the seeds slot receives; app/ fills it with the seeds feature (PD-35). */
export type SeedsSlotProps = Readonly<{
  headingRef: RefObject<HTMLHeadingElement | null>;
  scenarioId: string;
}>;

export type ScenarioWizardProps = Readonly<{
  initial: WizardState;
  /** ISO time of the restored draft's last save; null for a new scenario. */
  restoredAt: string | null;
  templates: readonly TemplateCardModel[];
  presets: readonly PresetFacts[];
  library: readonly LibrarySegmentOption[];
  examples: readonly string[];
  /** The scenario's base seed once the draft exists (shown read-only, G6). */
  seed: number | null;
  seedSummary: SeedSummary;
  renderSeeds: (slot: SeedsSlotProps) => ReactNode;
  startExtraction: StartExtraction;
}>;

function RestoredNote({ at }: { readonly at: string }) {
  return (
    <p className="readout text-xs text-muted-foreground" suppressHydrationWarning>
      Restored your draft from {formatClockTime(at)} ·{" "}
      {/* A full load, so the wizard starts from a fresh state instead of keeping this draft's. */}
      {/* eslint-disable-next-line @next/next/no-html-link-for-pages -- the full load is the point */}
      <a href="/scenarios/new" className="text-signal-ink underline underline-offset-3">
        Start over
      </a>
    </p>
  );
}

type StepBodyProps = Readonly<{
  props: ScenarioWizardProps;
  state: WizardState;
  dispatch: Dispatch<WizardAction>;
  headingRef: RefObject<HTMLHeadingElement | null>;
  questionLocked: boolean;
}>;

function StepBody({ props, state, dispatch, headingRef, questionLocked }: StepBodyProps) {
  if (state.step === 1) {
    return state.scenarioId
      ? props.renderSeeds({ headingRef, scenarioId: state.scenarioId })
      : null;
  }
  if (state.step === 2) {
    return (
      <WizardStepPopulation
        headingRef={headingRef}
        state={state}
        dispatch={dispatch}
        presets={props.presets}
        library={props.library}
        seed={props.seed}
      />
    );
  }
  return (
    <WizardStepQuestion
      headingRef={headingRef}
      state={state}
      dispatch={dispatch}
      templates={props.templates}
      examples={props.examples}
      locked={questionLocked}
    />
  );
}

type HeaderProps = Readonly<{ step: number; scenarioId: string | null; restoredAt: string | null }>;

/** Stepper (completed steps link back once the draft exists, PD-24) and the draft-restore line. */
function WizardHeader({ step, scenarioId, restoredAt }: HeaderProps) {
  const hrefFor = scenarioId
    ? (index: number) => `/scenarios/new?draft=${scenarioId}&step=${index + 1}`
    : undefined;
  return (
    <div className="flex flex-col gap-3">
      <Stepper steps={WIZARD_STEPS} current={step} hrefFor={hrefFor} />
      {restoredAt ? <RestoredNote at={restoredAt} /> : null}
    </div>
  );
}

/** UI §6.2: three steps; the draft exists after step 1 (FR-SCN-03); Back/Next keep input; autosave every 800 ms. */
export function ScenarioWizard(props: ScenarioWizardProps) {
  const [state, dispatch] = useReducer(wizardReducer, props.initial);
  const headingRef = useRef<HTMLHeadingElement>(null);
  // Frozen at mount: the draft created in this session must not read as "restored" after its URL update.
  const [restoredAt] = useState(props.restoredAt);
  const { saveNow, questionLocked } = useAutosave(state, dispatch);
  const flow = useWizardFlow({
    state,
    dispatch,
    headingRef,
    seedCount: props.seedSummary.count,
    saveNow,
    startExtraction: props.startExtraction,
  });
  const id = state.scenarioId;
  return (
    <div className="flex flex-col gap-8 pb-36 md:pb-28">
      <WizardHeader step={state.step} scenarioId={id} restoredAt={restoredAt} />
      <div className="grid gap-8 lg:grid-cols-[minmax(0,1fr)_20rem] lg:gap-12">
        <div className="flex max-w-[40rem] min-w-0 flex-col gap-8">
          <StepBody {...{ props, state, dispatch, headingRef, questionLocked }} />
        </div>
        <WizardSummary
          state={state}
          templates={props.templates}
          presets={props.presets}
          seeds={props.seedSummary}
        />
      </div>
      {flow.createError ? (
        <ErrorState
          title="Couldn’t create the scenario."
          body={`${flow.createError} Your answers are kept; try again.`}
          onRetry={flow.next}
          retryLabel="Try again"
          className="max-w-[40rem]"
        />
      ) : null}
      <WizardFooter
        step={state.step}
        blocker={nextBlocker(state)}
        savedAt={state.savedAt}
        pending={flow.pending}
        confirmDiscard={!id && state.question.trim().length > 0}
        onBack={flow.back}
        onSaveDraft={flow.saveDraft}
        onNext={flow.next}
      />
    </div>
  );
}
