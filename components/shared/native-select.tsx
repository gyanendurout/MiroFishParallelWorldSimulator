"use client";

import { ChevronDownIcon } from "lucide-react";
import { useId, type ComponentProps } from "react";

import { cn } from "@/lib/utils";

type NativeSelectProps = ComponentProps<"select"> & {
  readonly label: string;
  readonly hideLabel?: boolean;
};

/** PD-11: token-styled native select for single-value filters; mobile gets the platform picker. */
export function NativeSelect({
  label,
  hideLabel = false,
  className,
  children,
  id: idProp,
  ...props
}: NativeSelectProps) {
  const generatedId = useId();
  const id = idProp ?? generatedId; // one id for the select and its label, whoever supplies it
  return (
    <span className={cn("inline-flex flex-col gap-1", className)}>
      <label htmlFor={id} className={cn("text-sm font-medium", hideLabel && "sr-only")}>
        {label}
      </label>
      <span className="relative inline-flex">
        <select
          id={id}
          className="h-10 w-full cursor-pointer appearance-none rounded-md border border-input bg-card pr-9 pl-3 text-base text-foreground transition-colors duration-(--dur-2) hover:bg-accent disabled:cursor-not-allowed disabled:opacity-45 aria-invalid:border-destructive md:text-md pointer-coarse:min-h-11"
          {...props}
        >
          {children}
        </select>
        <ChevronDownIcon
          aria-hidden
          className="pointer-events-none absolute top-1/2 right-3 size-4 -translate-y-1/2 text-muted-foreground"
        />
      </span>
    </span>
  );
}
