"use client";

import { useState } from "react";

import { ErrorState } from "@/components/shared/error-state";
import { notify } from "@/components/shared/notify";
import { StatusPill, pillForPanelStatus } from "@/components/shared/status-pill";

import type { PanelInterviewDto } from "../contract-stub";
import { retryPanelAction } from "../stub-actions";

type PanelProgressProps = Readonly<{
  panel: PanelInterviewDto;
  onRetried: (interviewId: string) => void;
}>;

/** "41 of 60 answered" on a world meter (UI §6.6); a failed panel offers a retry that skips answered agents (R29). */
export function PanelProgress({ panel, onRetried }: PanelProgressProps) {
  const { answered, total } = panel.progress;
  const [retrying, setRetrying] = useState(false);
  const retry = async () => {
    setRetrying(true);
    const result = await retryPanelAction(panel.id);
    setRetrying(false);
    if (result.ok) onRetried(result.data.interview.id);
    else notify.error("The panel didn’t restart. Try again in a moment.");
  };
  return (
    <section aria-label="Panel progress" className="flex flex-col gap-4">
      <header className="flex flex-wrap items-center gap-3">
        <h2 className="font-serif text-display-sm">{panel.title}</h2>
        <StatusPill status={pillForPanelStatus(panel.status)} live={panel.status === "running"} />
      </header>
      {panel.status === "failed" ? (
        <ErrorState
          title="The panel stopped."
          body={`${answered} of ${total} answered. Retrying skips the agents that already answered.`}
          onRetry={retrying ? undefined : () => void retry()}
          retryLabel="Retry panel"
        />
      ) : null}
      <div className="flex flex-col gap-2">
        <div
          role="progressbar"
          aria-label="Panel answers"
          aria-valuemin={0}
          aria-valuemax={total}
          aria-valuenow={answered}
          aria-valuetext={`${answered} of ${total} answered`}
          className="h-2 overflow-hidden rounded-full bg-muted"
        >
          <div className="h-full origin-left bg-world transition-transform duration-(--dur-3)" style={{ transform: `scaleX(${total > 0 ? answered / total : 0})` }} />
        </div>
        <p className="readout text-sm text-muted-foreground">{answered} of {total} answered</p>
      </div>
    </section>
  );
}
