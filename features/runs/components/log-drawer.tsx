"use client";

import { ChevronDownIcon, ChevronUpIcon, CircleXIcon, ClipboardCopyIcon, TriangleAlertIcon } from "lucide-react";
import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";

import { NativeSelect } from "@/components/shared/native-select";
import { notify } from "@/components/shared/notify";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Switch } from "@/components/ui/switch";
import { cn } from "@/lib/utils";
import { formatLogClock } from "@/lib/utils/format";

import type { JobEventDto } from "../contract-stub";
import { phaseLabel } from "../feed-model";

type Level = "all" | JobEventDto["level"];
type LogDrawerProps = Readonly<{ lines: readonly JobEventDto[]; replicaLabel: string; switcher: ReactNode }>;

const LEVEL_TEXT: Record<JobEventDto["level"], string> = {
  debug: "text-muted-foreground",
  info: "text-muted-foreground",
  warn: "text-warning-ink",
  error: "text-negative-ink",
};

function LevelMark({ level }: { readonly level: JobEventDto["level"] }) {
  if (level === "warn") return <TriangleAlertIcon aria-hidden className="size-3.5" />;
  if (level === "error") return <CircleXIcon aria-hidden className="size-3.5" />;
  return null;
}

function toText(lines: readonly JobEventDto[]): string {
  return lines.map((line) => `${formatLogClock(line.at)} ${line.level.toUpperCase()} ${phaseLabel(line.stepId)} ${line.message}`).join("\n");
}

/** Docked log: a 40 px bar with the warning count and latest line, expandable to 40% (or 70%) of the viewport. */
export function LogDrawer({ lines, replicaLabel, switcher }: LogDrawerProps) {
  const [open, setOpen] = useState(false);
  const [tall, setTall] = useState(false);
  const [level, setLevel] = useState<Level>("all");
  const [phase, setPhase] = useState("");
  const [search, setSearch] = useState("");
  const [autoScroll, setAutoScroll] = useState(true);
  const body = useRef<HTMLDivElement>(null);
  const warnings = lines.filter((line) => line.level === "warn").length;
  const latest = lines.at(-1);
  const latestError = lines.findLast((line) => line.level === "error");
  const shown = useMemo(
    () =>
      lines.filter(
        (line) =>
          (level === "all" || line.level === level) &&
          (phase === "" || phaseLabel(line.stepId).toLowerCase().includes(phase.toLowerCase())) &&
          (search === "" || line.message.toLowerCase().includes(search.toLowerCase())),
      ),
    [lines, level, phase, search],
  );
  useEffect(() => {
    if (open && autoScroll && body.current) body.current.scrollTop = body.current.scrollHeight;
  }, [open, autoScroll, shown.length]);
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(toText(shown));
      notify.success("Log copied");
    } catch {
      notify.error("Couldn’t copy the log: the browser blocked the clipboard.");
    }
  };
  return (
    <section aria-label="Log" className="sticky bottom-0 z-(--z-drawer) border-t border-border-strong bg-card/95 backdrop-blur">
      <p className="sr-only" aria-live="polite">{latestError ? `Error: ${latestError.message}` : ""}</p>
      <div className="flex min-h-10 items-center gap-3 px-gutter md:px-6">
        <button type="button" aria-expanded={open} aria-controls="run-log" onClick={() => setOpen((value) => !value)} className="flex min-h-10 min-w-0 flex-1 items-center gap-2 text-left text-sm">
          {open ? <ChevronDownIcon aria-hidden className="size-4 shrink-0" /> : <ChevronUpIcon aria-hidden className="size-4 shrink-0" />}
          <span className="readout shrink-0">Log · {warnings} {warnings === 1 ? "warning" : "warnings"}</span>
          {latest && !open ? <span className="readout truncate text-xs text-muted-foreground">{latest.message}</span> : null}
        </button>
        <span className="readout shrink-0 text-xs text-muted-foreground">{switcher}</span>
      </div>
      {open ? (
        <div id="run-log" className="flex flex-col gap-2 px-gutter pb-3 md:px-6">
          <div className="flex flex-wrap items-end gap-3">
            <NativeSelect label="Level" value={level} onChange={(event) => setLevel(event.target.value as Level)}>
              <option value="all">All</option>
              <option value="info">Info</option>
              <option value="warn">Warn</option>
              <option value="error">Error</option>
            </NativeSelect>
            <label className="flex flex-col gap-1 text-sm font-medium">
              Phase
              <Input value={phase} onChange={(event) => setPhase(event.target.value)} placeholder="R07" className="w-24" />
            </label>
            <label className="flex flex-col gap-1 text-sm font-medium">
              Search
              <Input value={search} onChange={(event) => setSearch(event.target.value)} className="w-44" />
            </label>
            <Button size="sm" variant="secondary" icon={<ClipboardCopyIcon aria-hidden />} onClick={() => void copy()}>Copy log</Button>
            <Button size="sm" variant="ghost" aria-pressed={tall} onClick={() => setTall((value) => !value)}>{tall ? "Shorter" : "Taller"}</Button>
            <label className="flex min-h-8 items-center gap-2 text-sm">
              <Switch size="sm" checked={autoScroll} onCheckedChange={setAutoScroll} aria-label="Auto-scroll" />
              Auto-scroll
            </label>
          </div>
          <div ref={body} role="log" aria-label={`${replicaLabel} log`} tabIndex={0} className={cn("overflow-y-auto rounded-md border border-border bg-background p-2", tall ? "h-[70vh]" : "h-[40vh]")}>
            {shown.length === 0 ? <p className="text-sm text-muted-foreground">No log lines match.</p> : null}
            {shown.map((line) => (
              <div key={line.seq} className="readout border-b border-border/50 py-1 text-xs">
                <div className="flex flex-wrap gap-x-3">
                  <span className="text-muted-foreground">{formatLogClock(line.at)}</span>
                  <span className={cn("inline-flex items-center gap-1 font-semibold", LEVEL_TEXT[line.level])}>
                    <LevelMark level={line.level} />
                    {line.level.toUpperCase()}
                  </span>
                  <span className="text-muted-foreground">{phaseLabel(line.stepId)}</span>
                  <span>{line.message}</span>
                </div>
                <details className="pl-4">
                  <summary className="cursor-pointer text-muted-foreground">data</summary>
                  <pre className="overflow-x-auto">{JSON.stringify(line.data, null, 2)}</pre>
                </details>
              </div>
            ))}
          </div>
        </div>
      ) : null}
    </section>
  );
}
