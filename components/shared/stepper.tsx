import { CheckIcon } from "lucide-react";
import Link from "next/link";

import { cn } from "@/lib/utils";

export type StepState = "complete" | "current" | "upcoming" | "error";

export function stepState(index: number, current: number, errors: readonly number[]): StepState {
  if (errors.includes(index)) return "error";
  if (index < current) return "complete";
  return index === current ? "current" : "upcoming";
}

const MARKER: Record<StepState, string> = {
  complete: "bg-foreground text-background",
  current: "border-2 border-primary text-foreground",
  upcoming: "border border-border-strong text-muted-foreground",
  error: "border-2 border-destructive text-destructive",
};
const LABEL: Record<StepState, string> = {
  complete: "",
  current: "font-semibold",
  upcoming: "text-muted-foreground",
  error: "text-destructive",
};
const PERCENT = 100;

type StepItemProps = Readonly<{ label: string; index: number; state: StepState; href?: string }>;

function StepItem({ label, index, state, href }: StepItemProps) {
  const marker = (
    <span
      className={cn(
        "grid size-6 place-items-center rounded-full text-xs font-semibold",
        MARKER[state],
      )}
    >
      {state === "complete" ? <CheckIcon aria-hidden className="size-3.5" /> : null}
      {state === "error" ? "!" : null}
      {state === "current" || state === "upcoming" ? index + 1 : null}
    </span>
  );
  const text = <span className={cn("text-md", LABEL[state])}>{label}</span>;
  return (
    <li className="flex items-center gap-3" aria-current={state === "current" ? "step" : undefined}>
      {index > 0 ? <span aria-hidden className="h-px w-10 bg-border-strong" /> : null}
      {state === "complete" && href ? (
        <Link href={href} className="flex min-h-6 items-center gap-2 rounded-sm hover:underline">
          {marker}
          {text}
        </Link>
      ) : (
        <span className="flex items-center gap-2">
          {marker}
          {text}
        </span>
      )}
    </li>
  );
}

type StepperProps = Readonly<{
  steps: readonly string[];
  current: number;
  errors?: readonly number[];
  hrefFor?: (index: number) => string;
}>;

/** UI §5.2: 24 px markers; completed steps are links, future steps are not; mobile shows "Step 2 of 3 · Seeds" + bar. */
export function Stepper({ steps, current, errors = [], hrefFor }: StepperProps) {
  return (
    <nav aria-label="Steps">
      <p className="kicker md:hidden">
        Step {current + 1} of {steps.length} · {steps[current]}
      </p>
      <div aria-hidden className="mt-2 h-1 overflow-hidden rounded-full bg-muted md:hidden">
        <div
          className="h-full bg-foreground"
          style={{ width: `${((current + 1) / steps.length) * PERCENT}%` }}
        />
      </div>
      <ol className="hidden flex-wrap items-center gap-3 md:flex">
        {steps.map((label, index) => (
          <StepItem
            key={label}
            label={label}
            index={index}
            state={stepState(index, current, errors)}
            href={hrefFor?.(index)}
          />
        ))}
      </ol>
    </nav>
  );
}
