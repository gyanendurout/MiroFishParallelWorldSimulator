"use client";

import { DownloadIcon, Table2Icon } from "lucide-react";
import { useId, useState, type ReactNode } from "react";

import { ErrorState } from "@/components/shared/error-state";
import { downloadCsv } from "@/components/shared/table-export";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { cn } from "@/lib/utils";

import { ChartLegend, type LegendItem } from "./chart-legend";
import { DataTable, type ChartTable } from "./data-table";

export type ChartState = "ready" | "loading" | "refreshing" | "empty" | "error";
export type FigureSize = "inline" | "wide" | "full";

type ChartFigureProps = Readonly<{
  id?: string;
  figureLabel?: string;
  title: string;
  subtitle?: string;
  legend?: readonly LegendItem[];
  onToggleSeries?: (id: string) => void;
  caption?: string;
  emptyCaption?: string;
  source: string;
  summary: string;
  table: ChartTable;
  csvFilename: string;
  height: number;
  size?: FigureSize;
  state?: ChartState;
  onRetry?: () => void;
  children: ReactNode;
}>;

type BodyProps = Readonly<{
  state: ChartState;
  showTable: boolean;
  table: ChartTable;
  height: number;
  onRetry?: () => void;
  children: ReactNode;
}>;

/** First load = chart-sized skeleton; refetch keeps the previous render at 60%; error stays inside the figure (UI §7.3). */
function FigureBody({ state, showTable, table, height, onRetry, children }: BodyProps) {
  if (state === "loading") {
    return <Skeleton className="w-full rounded-md" style={{ height }} />;
  }
  if (state === "error") {
    return (
      <ErrorState
        title="Couldn’t load this chart."
        body="The rest of the page still works. Try again in a moment."
        onRetry={onRetry}
      />
    );
  }
  if (showTable) return <DataTable table={table} />;
  return (
    <div
      className={cn(
        "min-w-0 transition-opacity duration-(--dur-fade)",
        state === "refreshing" && "opacity-60",
      )}
      style={{ height }}
    >
      {children}
    </div>
  );
}

type ToolbarProps = Readonly<{
  showTable: boolean;
  onToggleTable: () => void;
  onDownload: () => void;
}>;

function FigureToolbar({ showTable, onToggleTable, onDownload }: ToolbarProps) {
  return (
    <span className="flex gap-1" data-print="hide">
      <Button
        variant="ghost"
        size="sm"
        aria-pressed={showTable}
        icon={<Table2Icon aria-hidden />}
        onClick={onToggleTable}
      >
        Table view
      </Button>
      <Button variant="ghost" size="sm" icon={<DownloadIcon aria-hidden />} onClick={onDownload}>
        Download CSV
      </Button>
    </span>
  );
}

type HeaderProps = Readonly<{
  titleId: string;
  figureLabel?: string;
  title: string;
  subtitle?: string;
}>;

function FigureHeader({ titleId, figureLabel, title, subtitle }: HeaderProps) {
  return (
    <header className="flex flex-col gap-1">
      {figureLabel ? (
        <span className="readout text-xs text-muted-foreground">{figureLabel}</span>
      ) : null}
      <h3 id={titleId} className="text-lg font-semibold">
        {title}
      </h3>
      {subtitle ? <p className="text-sm text-muted-foreground">{subtitle}</p> : null}
    </header>
  );
}

type CaptionProps = Readonly<{ note?: string; source: string; toolbar: ReactNode }>;

/** The figure's last child: takeaway or limitation, then the source line with the toolbar. */
function FigureCaption({ note, source, toolbar }: CaptionProps) {
  return (
    <figcaption className="flex flex-col gap-2">
      {note ? <span className="max-w-[60ch] text-sm text-ink-2">{note}</span> : null}
      <span className="flex flex-wrap items-center justify-between gap-2">
        <span className="readout text-xs text-muted-foreground">{source}</span>
        {toolbar}
      </span>
    </figcaption>
  );
}

/**
 * UI §5.6: Fig. label, finding title, subtitle, legend (≥ 2 series, above the plot per §7.3), plot or its table
 * twin, then the figcaption (takeaway or limitation, source line, toolbar) as the figure's last child. The
 * one-sentence summary describes the figure for assistive tech.
 */
export function ChartFigure(props: ChartFigureProps) {
  const { legend, table, size = "inline" } = props;
  const state = props.state ?? "ready";
  const [showTable, setShowTable] = useState(false);
  const titleId = useId();
  const summaryId = useId();
  const note =
    state === "empty" ? (props.emptyCaption ?? "No data yet: starts after Day 1") : props.caption;
  // Loading, failed and empty figures have no rows to show or download.
  const toolbar =
    state === "ready" || state === "refreshing" ? (
      <FigureToolbar
        showTable={showTable}
        onToggleTable={() => setShowTable((value) => !value)}
        onDownload={() => downloadCsv(props.csvFilename, table.columns, table.rows)}
      />
    ) : null;
  return (
    <figure
      data-chart
      id={props.id}
      data-size={size}
      aria-labelledby={titleId}
      aria-describedby={summaryId}
      className="flex min-w-0 flex-col gap-3 rounded-lg border border-border bg-card px-6 pt-5 pb-6 shadow-sheet"
    >
      <FigureHeader
        titleId={titleId}
        figureLabel={props.figureLabel}
        title={props.title}
        subtitle={props.subtitle}
      />
      {legend && legend.length >= 2 ? (
        <ChartLegend items={legend} onToggle={props.onToggleSeries} />
      ) : null}
      <FigureBody
        state={state}
        showTable={showTable}
        table={table}
        height={props.height}
        onRetry={props.onRetry}
      >
        {props.children}
      </FigureBody>
      <p id={summaryId} className="sr-only">
        {props.summary}
      </p>
      <FigureCaption note={note} source={props.source} toolbar={toolbar} />
    </figure>
  );
}
