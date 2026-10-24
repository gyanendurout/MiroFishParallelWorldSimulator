"use client";

import { useEffect, useRef, useState } from "react";

import type { CostEstimate } from "@/lib/engine/schemas/cost";
import type { ApiResult } from "@/lib/utils/api";

import type { CreateRunGroupBody } from "../run-setup-model";

const DEBOUNCE_MS = 300;

type Draft = Omit<CreateRunGroupBody, "requestId">;
export type EstimateAction = (
  draft: Draft,
) => Promise<ApiResult<Readonly<{ estimate: CostEstimate; warnings: readonly string[] }>>>;
export type RunEstimate = Readonly<{
  estimate: CostEstimate | null;
  warnings: readonly string[];
  error: Readonly<{ code: string; message: string; details?: unknown }> | null;
  loading: boolean;
}>;

type Settled = Readonly<{
  key: string;
  estimate: CostEstimate | null;
  warnings: readonly string[];
  error: RunEstimate["error"];
}>;

/** Debounced R15 call (API R15: 300 ms). The previous estimate stays while a new one loads. */
export function useRunEstimate(draft: Draft, action: EstimateAction): RunEstimate {
  const [settled, setSettled] = useState<Settled | null>(null);
  const sequence = useRef(0);
  const key = JSON.stringify(draft);
  useEffect(() => {
    const mine = ++sequence.current;
    const timer = window.setTimeout(async () => {
      const result = await action(JSON.parse(key) as Draft);
      if (mine !== sequence.current) return;
      setSettled(
        result.ok
          ? { key, estimate: result.data.estimate, warnings: result.data.warnings, error: null }
          : { key, estimate: null, warnings: [], error: result.error },
      );
    }, DEBOUNCE_MS);
    return () => window.clearTimeout(timer);
  }, [key, action]);
  return {
    estimate: settled?.estimate ?? null,
    warnings: settled?.warnings ?? [],
    error: settled?.error ?? null,
    loading: settled?.key !== key,
  };
}
