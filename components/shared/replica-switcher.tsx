"use client";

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

const DOT: Record<ReplicaDot, string> = {
  done: "bg-foreground",
  running: "bg-world-glow",
  failed: "bg-destructive",
  waiting: "bg-muted-foreground",
};

/** UI §11.3: `Replica 1 · 2 · 3` (labels 1-based for indexes 0…n−1) with a status dot; a select below 768 px. */
export function ReplicaSwitcher({ count, value, onChange, dotFor }: ReplicaSwitcherProps) {
  const name = useId();
  const options = Array.from({ length: count }, (_, index) => ({
    value: String(index),
    label: String(index + 1),
    ariaLabel: `Replica ${index + 1} of ${count}`,
    badge: dotFor ? (
      <span aria-hidden className={cn("size-1.5 rounded-full", DOT[dotFor(index)])} />
    ) : undefined,
  }));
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
