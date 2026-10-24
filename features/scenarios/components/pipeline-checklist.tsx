import { CheckIcon, LoaderCircleIcon } from "lucide-react";

import { cn } from "@/lib/utils";

import type { PipelineStep } from "../hub-model";

type PipelineChecklistProps = Readonly<{
  steps: readonly PipelineStep[];
  /** The step that is in progress right now (spinner), if any. */
  activeId: string | null;
  next: string | null;
}>;

/** UI §6.3 Overview: seeds → knowledge → world → runs, with counts in readout type. */
export function PipelineChecklist({ steps, activeId, next }: PipelineChecklistProps) {
  return (
    <section aria-labelledby="pipeline-heading" className="flex flex-col gap-3">
      <h2 id="pipeline-heading" className="kicker">
        Pipeline
      </h2>
      <ol className="divide-y divide-border border-y border-border">
        {steps.map((step) => (
          <li key={step.id} className="flex items-center gap-3 py-3">
            <span
              aria-hidden
              className={cn(
                "grid size-6 shrink-0 place-items-center rounded-full border",
                step.done ? "border-foreground bg-foreground text-background" : "border-border-strong text-world-ink",
              )}
            >
              {step.done ? (
                <CheckIcon className="size-3.5" />
              ) : activeId === step.id ? (
                <LoaderCircleIcon className="size-3.5 motion-safe:animate-spin" />
              ) : null}
            </span>
            <span className={cn("flex-1", !step.done && "text-muted-foreground")}>
              {step.label}
              <span className="sr-only">{step.done ? ", done" : ", not done"}</span>
            </span>
            <span className="readout text-sm text-muted-foreground">{step.count}</span>
          </li>
        ))}
      </ol>
      {next ? <p className="text-sm text-muted-foreground">Next: {next}</p> : null}
    </section>
  );
}
