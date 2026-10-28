"use client";

import { useRouter, useSearchParams } from "next/navigation";
import { useEffect, useRef, useState, type Dispatch, type RefObject } from "react";

import { notify } from "@/components/shared/notify";

import type { ApiResult } from "@/lib/utils/api";
import { scenarioHref } from "@/lib/utils/routes";
import { createScenarioAction, updateScenarioAction } from "../actions";
import {
  asTemplate,
  stepFromParam,
  toSettingsPatch,
  type WizardAction,
  type WizardState,
  type WizardStep,
} from "../wizard-model";

/** `startExtractionAction` (features/knowledge), injected from app/ so features never import each other (PD-35). */
export type StartExtraction = (
  scenarioId: string,
) => Promise<ApiResult<{ alreadyRunning: boolean }>>;

type FlowInput = Readonly<{
  state: WizardState;
  dispatch: Dispatch<WizardAction>;
  headingRef: RefObject<HTMLHeadingElement | null>;
  seedCount: number;
  saveNow: () => Promise<boolean>;
  startExtraction: StartExtraction;
}>;

const draftUrl = (id: string, step: WizardStep): string =>
  `/scenarios/new?draft=${id}&step=${step + 1}`;

/**
 * Focus moves to the step heading on every step change after the first render (no slide, UI §6.2). A completed
 * step's Stepper link changes ?step=; it is read from the client URL, which our own replace() updates at once, so a
 * late server render can never pull the wizard back a step.
 */
function useStepSync(
  step: WizardStep,
  headingRef: RefObject<HTMLHeadingElement | null>,
  dispatch: Dispatch<WizardAction>,
) {
  const urlStep = stepFromParam(useSearchParams().get("step") ?? undefined);
  useEffect(() => dispatch({ type: "go", step: urlStep }), [dispatch, urlStep]);
  // Compare with the last step rather than a "mounted" flag: Strict Mode runs effects twice on mount.
  const shown = useRef(step);
  useEffect(() => {
    if (shown.current === step) return;
    shown.current = step;
    headingRef.current?.focus();
  }, [step, headingRef]);
}

/** Step 1 → 2: create the draft (FR-SCN-03) or update its question and template. */
async function saveQuestion(state: WizardState, requestId: string) {
  if (state.scenarioId) {
    return updateScenarioAction(state.scenarioId, {
      question: state.question,
      template: asTemplate(state.template),
    });
  }
  return createScenarioAction({
    requestId,
    question: state.question,
    template: asTemplate(state.template) ?? "custom",
    settings: toSettingsPatch(state),
  });
}

/** Wizard navigation: Back/Next keep input, the URL carries `?draft&step` (PD-24), Create starts reading seeds. */
export function useWizardFlow(input: FlowInput) {
  const { state, dispatch, headingRef, seedCount, saveNow, startExtraction } = input;
  const router = useRouter();
  const [pending, setPending] = useState(false);
  const [createError, setCreateError] = useState<string | null>(null);
  const [requestId] = useState(() => crypto.randomUUID());
  useStepSync(state.step, headingRef, dispatch);

  const go = (step: WizardStep, id = state.scenarioId) => {
    dispatch({ type: "go", step });
    if (id) router.replace(draftUrl(id, step), { scroll: false });
  };
  const run = async (task: () => Promise<void>) => {
    setPending(true);
    try {
      await task();
    } finally {
      setPending(false);
    }
  };
  const next = () =>
    run(async () => {
      if (state.step === 0) {
        const result = await saveQuestion(state, requestId);
        if (!result.ok) return notify.error(result.error.message);
        const { id, updatedAt } = result.data.scenario;
        dispatch({ type: "saved", scenarioId: id, at: updatedAt });
        return go(1, id);
      }
      if (state.step === 1) return go(2);
      await create();
    });
  const create = async () => {
    setCreateError(null);
    if (!state.scenarioId) return;
    if (!(await saveNow())) return setCreateError("The population settings didn’t save.");
    const started = await startExtraction(state.scenarioId);
    if (!started.ok) return setCreateError(started.error.message);
    const reading = seedCount === 1 ? "Reading 1 seed…" : `Reading ${seedCount} seeds…`;
    notify.success(seedCount ? `Scenario created. ${reading}` : "Scenario created.");
    router.push(scenarioHref(state.scenarioId));
  };
  const back = () => (state.step === 0 ? router.push("/") : go((state.step - 1) as WizardStep));
  const saveDraft = () =>
    run(async () => {
      if (await saveNow()) notify.success("Draft saved.");
    });
  return { pending, createError, next: () => void next(), back, saveDraft: () => void saveDraft() };
}
