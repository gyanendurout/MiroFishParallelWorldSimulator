"use client";

import type { ReactNode } from "react";

import { cn } from "@/lib/utils";

export type SegmentOption<V extends string> = Readonly<{
  value: V;
  label: string;
  ariaLabel?: string;
  icon?: ReactNode;
  badge?: ReactNode;
}>;

type SegmentedControlProps<V extends string> = Readonly<{
  label: string;
  name: string;
  options: readonly SegmentOption<V>[];
  value: V | null;
  onChange: (value: V) => void;
  className?: string;
}>;

/** Native radios styled as a segmented control: one tab stop, arrow keys move (UI §9.3). */
export function SegmentedControl<V extends string>({
  label,
  name,
  options,
  value,
  onChange,
  className,
}: SegmentedControlProps<V>) {
  return (
    <div
      role="radiogroup"
      aria-label={label}
      className={cn("inline-flex rounded-md border border-border bg-muted p-0.5", className)}
    >
      {options.map((option) => (
        <label
          key={option.value}
          className="relative inline-flex min-h-8 cursor-pointer items-center gap-1.5 rounded-sm px-3 text-sm text-muted-foreground transition-colors duration-(--dur-2) select-none hover:text-foreground has-checked:bg-card has-checked:font-semibold has-checked:text-foreground has-checked:shadow-sheet has-focus-visible:outline-2 has-focus-visible:outline-offset-2 has-focus-visible:outline-ring pointer-coarse:min-h-11 [&_svg]:size-4"
        >
          <input
            type="radio"
            name={name}
            value={option.value}
            aria-label={option.ariaLabel}
            checked={value === option.value}
            onChange={() => onChange(option.value)}
            className="sr-only"
          />
          {option.icon}
          {option.label}
          {option.badge}
        </label>
      ))}
    </div>
  );
}
