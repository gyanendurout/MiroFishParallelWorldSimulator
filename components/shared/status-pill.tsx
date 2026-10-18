import {
  BanIcon,
  CheckIcon,
  CircleDashedIcon,
  CircleDotIcon,
  ClockIcon,
  ContrastIcon,
  LoaderCircleIcon,
  XIcon,
  type LucideIcon,
} from "lucide-react";

import { cn } from "@/lib/utils";

export const PILL_STATUSES = [
  "draft",
  "reading",
  "mapping",
  "building",
  "writing",
  "ready",
  "queued",
  "running",
  "complete",
  "partial",
  "failed",
  "cancelled",
] as const;
export type PillStatus = (typeof PILL_STATUSES)[number];
/** Mirrors RUN_STATUSES, REPORT_STATUSES and INTERVIEW_STATUSES (lib/engine/schemas/enums.ts) as plain props. */
export type RunStatusValue =
  "queued" | "running" | "completed" | "completed_partial" | "failed" | "cancelled";
export type ReportStatusValue = "queued" | "generating" | "ready" | "partial" | "failed";
export type PanelStatusValue = "active" | "queued" | "running" | "completed" | "failed";

type Tone = "muted" | "world" | "ink" | "warning" | "destructive";
type PillSpec = Readonly<{ label: string; Icon: LucideIcon | null; tone: Tone; spin?: boolean }>;

const PILLS: Record<PillStatus, PillSpec> = {
  draft: { label: "Draft", Icon: CircleDashedIcon, tone: "muted" },
  reading: { label: "Reading seeds", Icon: LoaderCircleIcon, tone: "world", spin: true },
  mapping: { label: "Mapping knowledge", Icon: LoaderCircleIcon, tone: "world", spin: true },
  building: { label: "Building world", Icon: LoaderCircleIcon, tone: "world", spin: true },
  writing: { label: "Writing", Icon: LoaderCircleIcon, tone: "world", spin: true },
  ready: { label: "World ready", Icon: CircleDotIcon, tone: "world" },
  queued: { label: "Queued", Icon: ClockIcon, tone: "muted" },
  running: { label: "Running", Icon: null, tone: "world" },
  complete: { label: "Complete", Icon: CheckIcon, tone: "ink" },
  partial: { label: "Partial", Icon: ContrastIcon, tone: "warning" },
  failed: { label: "Failed", Icon: XIcon, tone: "destructive" },
  cancelled: { label: "Cancelled", Icon: BanIcon, tone: "muted" },
};

const TONES: Record<Tone, string> = {
  muted: "bg-muted text-muted-foreground",
  world: "bg-world-wash text-world-ink",
  ink: "bg-secondary text-foreground",
  warning: "bg-warning-wash text-warning-ink",
  destructive: "border border-destructive bg-card text-destructive",
};

export function pillForRunStatus(status: RunStatusValue): PillStatus {
  switch (status) {
    case "completed":
      return "complete";
    case "completed_partial":
      return "partial";
    default:
      return status;
  }
}

export function pillForReportStatus(status: ReportStatusValue): PillStatus {
  switch (status) {
    case "generating":
      return "writing";
    case "ready":
      return "complete";
    default:
      return status;
  }
}

export function pillForPanelStatus(status: PanelStatusValue): PillStatus {
  switch (status) {
    case "active":
      return "ready";
    case "completed":
      return "complete";
    default:
      return status;
  }
}

type StatusPillProps = Readonly<{
  status: PillStatus;
  label?: string;
  live?: boolean;
  className?: string;
}>;

/** UI §5.8: icon + label on a wash, never colour alone. `live` makes the page's main pill a polite status region. */
export function StatusPill({ status, label, live = false, className }: StatusPillProps) {
  const { Icon, spin, tone, label: defaultLabel } = PILLS[status];
  return (
    <span
      role={live ? "status" : undefined}
      className={cn(
        "inline-flex h-6 items-center gap-1.5 rounded-full px-2 text-xs font-medium whitespace-nowrap",
        TONES[tone],
        className,
      )}
    >
      {status === "running" ? (
        <span
          aria-hidden
          className="size-2 rounded-full bg-world-glow motion-safe:animate-beacon"
        />
      ) : null}
      {Icon ? (
        <Icon aria-hidden className={cn("size-3.5", spin && "motion-safe:animate-spin")} />
      ) : null}
      {label ?? defaultLabel}
    </span>
  );
}
