"use client";

import { useEffect, useRef, useState } from "react";

import {
  advancePoll,
  INITIAL_POLL_STATE,
  nextPollDelay,
  POLL_BASE_MS,
  shouldShowPollError,
  type PollOutcome,
} from "@/lib/utils/polling";

/** Incremental feeds (posts, logs; PD-08): same cadence and error rules as snapshots, paused while hidden. */
export function useIncrementalPoll(
  tick: () => Promise<Exclude<PollOutcome, "error">>,
  active: boolean,
): Readonly<{ showError: boolean; retryNow: () => void }> {
  const [showError, setShowError] = useState(false);
  const tickRef = useRef(tick);
  const runRef = useRef<() => void>(() => {});
  useEffect(() => {
    tickRef.current = tick;
  });
  useEffect(() => {
    if (!active) return;
    let state = INITIAL_POLL_STATE;
    let timer: number | undefined;
    let stopped = false;
    let inFlight = false;
    const run = async () => {
      window.clearTimeout(timer);
      if (document.visibilityState === "hidden" || inFlight) return;
      inFlight = true;
      const outcome = await tickRef.current().catch(() => "error" as const);
      inFlight = false;
      state = advancePoll(state, outcome);
      if (stopped) return;
      setShowError(shouldShowPollError(state));
      timer = window.setTimeout(() => void run(), nextPollDelay(state));
    };
    runRef.current = () => void run();
    const onVisible = () => document.visibilityState === "visible" && void run();
    timer = window.setTimeout(() => void run(), POLL_BASE_MS);
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      stopped = true;
      window.clearTimeout(timer);
      document.removeEventListener("visibilitychange", onVisible);
    };
  }, [active]);
  return { showError, retryNow: () => runRef.current() };
}
