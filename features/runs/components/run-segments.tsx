"use client";

import type { ReactNode } from "react";

import { SegmentedControl } from "@/components/shared/segmented-control";
import { cn } from "@/lib/utils";

export type RunSegment = "metrics" | "feed" | "forum" | "events";
const OPTIONS = [
  { value: "metrics" as const, label: "Metrics" },
  { value: "feed" as const, label: "Feed" },
  { value: "forum" as const, label: "Forum" },
  { value: "events" as const, label: "Events" },
];

type RunSegmentsProps = Readonly<{
  value: RunSegment;
  onChange: (value: RunSegment) => void;
  metrics: ReactNode;
  stream: ReactNode;
  events: ReactNode;
}>;

/** Below 1024 px a segmented control picks the panel; from 1024 px all panels show in the 7/5 grid. */
export function RunSegments({ value, onChange, metrics, stream, events }: RunSegmentsProps) {
  const streamShown = value === "feed" || value === "forum";
  return (
    <div className="flex flex-col gap-stack">
      <SegmentedControl label="Run panels" name="run-panels" options={OPTIONS} value={value} onChange={onChange} className="self-start lg:hidden" />
      <div className="grid gap-stack lg:grid-cols-12 lg:items-start">
        <div className={cn("flex min-w-0 flex-col gap-stack lg:col-span-7", value !== "metrics" && "max-lg:hidden")}>{metrics}</div>
        <div className={cn("min-w-0 lg:sticky lg:top-20 lg:col-span-5", !streamShown && "max-lg:hidden")}>{stream}</div>
      </div>
      <div className={cn(value !== "events" && "max-lg:hidden")}>{events}</div>
    </div>
  );
}
