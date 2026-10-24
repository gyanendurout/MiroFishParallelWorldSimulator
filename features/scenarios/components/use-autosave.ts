"use client";

import { useCallback, useEffect, useRef, useState, type Dispatch } from "react";

import { notify } from "@/components/shared/notify";

import type { ApiErr } from "../contract-stub";
// Contract stub: switch to "../actions" when Lane B T3.2 lands (T4.7.5 at the latest).
import { updateScenarioAction } from "../stub-actions";
import { autosavePatch, type WizardAction, type WizardState } from "../wizard-model";

const DEBOUNCE_MS = 800;

/** Everything autosave writes; a change in this key schedules a save. */
function saveKey(state: WizardState): string {
  const { question, template, preset, populationSize, segmentSource, libraryShares, userSegments } =
    state;
  return JSON.stringify([
    question,
    template,
    preset,
    populationSize,
    segmentSource,
    libraryShares,
    userSegments,
  ]);
}

const isLockedConflict = (error: ApiErr["error"]): boolean =>
  error.code === "CONFLICT" &&
  (error.details as { reason?: unknown } | undefined)?.reason === "locked_after_world";

export type Autosave = Readonly<{ saveNow: () => Promise<boolean>; questionLocked: boolean }>;

/**
 * FR-SCN-03 autosave (PD-24): once a draft exists, edits are written 800 ms after the last change through
 * updateScenarioAction. A `locked_after_world` conflict stops sending question and template; other failures toast.
 */
export function useAutosave(state: WizardState, dispatch: Dispatch<WizardAction>): Autosave {
  const [questionLocked, setQuestionLocked] = useState(false);
  const latest = useRef(state);
  const savedKey = useRef(saveKey(state));
  useEffect(() => {
    latest.current = state;
  });

  const sequence = useRef(0);
  const saveNow = useCallback(async (): Promise<boolean> => {
    const current = latest.current;
    if (!current.scenarioId) return false;
    const key = saveKey(current);
    const mine = ++sequence.current;
    const result = await updateScenarioAction(
      current.scenarioId,
      autosavePatch(current, { questionLocked }),
    );
    // A newer save started while this one was in flight: its answer, not this one, describes the draft.
    if (mine !== sequence.current) return result.ok;
    if (!result.ok) {
      if (isLockedConflict(result.error)) setQuestionLocked(true);
      else notify.error(`Couldn’t save the draft: ${result.error.message}`);
      return false;
    }
    savedKey.current = key;
    dispatch({ type: "saved", scenarioId: current.scenarioId, at: result.data.scenario.updatedAt });
    return true;
  }, [dispatch, questionLocked]);

  const key = saveKey(state);
  const knownId = useRef(state.scenarioId);
  useEffect(() => {
    // The create call that produced the id already wrote this state.
    if (state.scenarioId && knownId.current === null) savedKey.current = key;
    knownId.current = state.scenarioId;
    if (!state.scenarioId || key === savedKey.current) return;
    const timer = window.setTimeout(() => void saveNow(), DEBOUNCE_MS);
    return () => window.clearTimeout(timer);
  }, [key, state.scenarioId, saveNow]);

  return { saveNow, questionLocked };
}
