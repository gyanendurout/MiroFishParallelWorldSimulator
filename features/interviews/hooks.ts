"use client";

import { useEffect, useState } from "react";

import { usePolledResource, type PolledResource } from "@/components/shared/use-polled-resource";

import type { PanelEstimate, PanelInterviewDto } from "./contract-stub";
import { isFixtureId } from "./contract-stub";
import type { CreatePanelBody } from "./panel-model";
import { createPanelAction } from "./stub-actions";

type PanelEnvelope = Readonly<{ interview: PanelInterviewDto }>;

const ESTIMATE_DEBOUNCE_MS = 500;

/** R28 snapshot polling (ETag): stops at completed or failed. Fixture ids never poll (no route behind them). */
export function usePanelStatus(id: string, fallback: PanelInterviewDto): PolledResource<PanelEnvelope> {
  return usePolledResource<PanelEnvelope>({
    url: isFixtureId(id) ? null : `/api/interviews/${id}`,
    fallbackData: { interview: fallback },
    isTerminal: (data) => ["completed", "failed"].includes(data.interview.status),
    versionOf: (data) => `${data.interview.status}:${data.interview.progress.answered}`,
  });
}

export type EstimateState =
  | Readonly<{ kind: "idle" }>
  | Readonly<{ kind: "loading" }>
  | Readonly<{ kind: "ready"; estimate: PanelEstimate }>
  | Readonly<{ kind: "error" }>;

/**
 * Addendum G4: R27 `dryRun` returns the estimate without creating anything. Asked 500 ms after the last change, only
 * for a valid form; a late answer for an older form is dropped.
 */
export function usePanelEstimate(body: CreatePanelBody | null): EstimateState {
  const key = body ? JSON.stringify(body) : null;
  const [state, setState] = useState<{ key: string | null; value: EstimateState }>({ key: null, value: { kind: "idle" } });
  useEffect(() => {
    if (key === null) return;
    let stale = false;
    const timer = setTimeout(() => {
      void createPanelAction({ ...(JSON.parse(key) as CreatePanelBody), requestId: undefined, dryRun: true }).then((result) => {
        if (stale) return;
        setState({ key, value: result.ok ? { kind: "ready", estimate: result.data.estimate } : { kind: "error" } });
      });
    }, ESTIMATE_DEBOUNCE_MS);
    return () => {
      stale = true;
      clearTimeout(timer);
    };
  }, [key]);
  if (key === null) return { kind: "idle" };
  return state.key === key ? state.value : { kind: "loading" };
}
