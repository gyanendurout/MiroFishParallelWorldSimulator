"use client";

import { CheckIcon, XIcon } from "lucide-react";
import { useId } from "react";

import { cn } from "@/lib/utils";

import { NativeSelect } from "./native-select";
import { SegmentedControl } from "./segmented-control";

export type ReplicaDot = "done" | "running" | "failed" | "waiting";

type ReplicaSwitcherProps = Readonly<{
  count: number;
  value: number;
  onChange: (index: number) => void;
  dotFor?: (index: number) => ReplicaDot;
}>;

// Status is never colour alone (UI §7.1): each state has its own word and its own mark shape.
const STATUS_WORD: Record<ReplicaDot, string> = {
  done: "completed",
  running: "running",
  failed: "failed",
  waiting: "waiting",
};

function StatusMark({ status }: { readonly status: ReplicaDot }) {
  if (status === "done") return <CheckIcon aria-hidden strokeWidth={3} className="size-3" />;
  if (status === "failed")
    return <XIcon aria-hidden strokeWidth={3} className="size-3 text-destructive" />;
  return (
    <span
      aria-hidden
      className={cn(
        "size-2 rounded-full",
        status === "running" ? "bg-world-glow" : "border border-muted-foreground",
      )}
    />
  );
}

const replicaName = (index: number, count: number, status?: ReplicaDot): string =>
  `Replica ${index + 1} of ${count}${status ? `, ${STATUS_WORD[status]}` : ""}`;

/** UI §11.3: `Replica 1 · 2 · 3` (labels 1-based for indexes 0…n−1) with a status mark; a select below 768 px. */
export function ReplicaSwitcher({ count, value, onChange, dotFor }: ReplicaSwitcherProps) {
  const name = useId();
  const options = Array.from({ length: count }, (_, index) => {
    const status = dotFor?.(index);
    return {
      value: String(index),
      label: String(index + 1),
      ariaLabel: replicaName(index, count, status),
      badge: status ? <StatusMark status={status} /> : undefined,
    };
  });
  return (
    <>
      <span className="hidden items-center gap-2 md:inline-flex">
        <span className="text-sm text-muted-foreground">Replica</span>
        <SegmentedControl
          label="Replica"
          name={name}
          options={options}
          value={String(value)}
          onChange={(next) => onChange(Number(next))}
        />
      </span>
      <NativeSelect
        className="md:hidden"
        label="Replica"
        hideLabel
        value={value}
        onChange={(event) => onChange(Number(event.target.value))}
      >
        {options.map((option) => (
          <option key={option.value} value={option.value}>
            {option.ariaLabel}
          </option>
        ))}
      </NativeSelect>
    </>
  );
}
