"use client";

import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useEffect, useMemo, useRef, useState } from "react";

import { Callout } from "@/components/shared/callout";
import { ErrorState } from "@/components/shared/error-state";
import type { ReplicaDot } from "@/components/shared/replica-switcher";
import { ObservatoryWindow } from "@/components/shared/observatory-window";

import type { RunPageData, RunEventDto } from "../contract-stub";
import { NO_FILTERS, type StreamFilters } from "../feed-model";
import { useRunGroupStatus, useRunLog } from "../hooks";
import { formatValue } from "@/components/charts/axis";
import {
  frontier as frontierOf,
  groupHeadline,
  isTerminalGroup,
  roundAnnouncement,
  toReplicaLanes,
  toTimeline,
} from "../view-models";
import { EventTimeline } from "./event-timeline";
import { LiveFeed, type Platform } from "./live-feed";
import { LogDrawer } from "./log-drawer";
import { MetricCharts } from "./metric-charts";
import { MetricTiles } from "./metric-tiles";
import { MoreMetricsSheet } from "./more-metrics-sheet";
import { RunControls, type WriteReport } from "./run-controls";
import { RunProgressHeader } from "./run-progress-header";
import { RunSegments, type RunSegment } from "./run-segments";

type RunGroupMonitorProps = Readonly<{ data: RunPageData; writeReport: WriteReport }>;

const DOT: Record<string, ReplicaDot> = { completed: "done", completed_partial: "done", running: "running", failed: "failed", cancelled: "failed", queued: "waiting" };

/** The run page's client root and the only place that starts polling: group status, the log and the stream. */
export function RunGroupMonitor({ data, writeReport }: RunGroupMonitorProps) {
  const router = useRouter();
  const pathname = usePathname();
  const search = useSearchParams();
  const { data: status } = useRunGroupStatus(data.status.runGroup.id, data.status);
  const { runGroup, runs, events, aggregate } = status;
  const timeline = useMemo(() => toTimeline(status.rounds), [status.rounds]);
  const terminal = isTerminalGroup(runGroup.status);
  const frontier = frontierOf(runs);
  const lanes = toReplicaLanes(runs, timeline);
  const selected = data.selected.run;
  const log = useRunLog({ runId: selected.id, initial: data.selected.logs.items, active: !terminal });
  const [segment, setSegment] = useState<RunSegment>("metrics");
  const [platform, setPlatform] = useState<Platform>("feed");
  const [filters, setFilters] = useState<StreamFilters>(NO_FILTERS);
  const [activeEvent, setActiveEvent] = useState<RunEventDto | null>(null);
  const [initialFrontier] = useState(frontier);
  const initiallyTerminal = useRef(terminal);
  useEffect(() => {
    if (terminal && !initiallyTerminal.current) {
      initiallyTerminal.current = true;
      router.refresh(); // report links appear
    }
  }, [terminal, router]);

  const setParam = (name: string, value: string | null) => {
    const next = new URLSearchParams(search.toString());
    if (value === null) next.delete(name);
    else next.set(name, value);
    router.replace(`${pathname}?${next.toString()}`, { scroll: false });
  };
  const onSegment = (value: RunSegment) => {
    setSegment(value);
    if (value === "feed" || value === "forum") setPlatform(value);
  };
  const onEvent = (event: RunEventDto | null) => {
    setActiveEvent(event);
    setFilters(event ? { ...NO_FILTERS, eventsOnly: true, rounds: [event.round, timeline.length] } : NO_FILTERS);
  };
  const awareness = aggregate?.byRound.at(-1)?.metrics.awarenessRate?.median;
  const announcement = frontier > initialFrontier ? roundAnnouncement(frontier, timeline, typeof awareness === "number" ? formatValue("share", awareness) : null) : "";
  const usable = runs.some((run) => run.status === "completed" || run.status === "completed_partial");
  const replicasUsed = aggregate?.replicasUsed ?? runs.length;
  const source = `Run ${data.letter} · n = ${replicasUsed} · ${data.agents} agents`;
  const roundLabel = frontier > 0 ? (timeline[frontier - 1]?.label ?? null) : null;
  const etaSeconds = runs.map((run) => run.progress.etaSeconds).filter((eta): eta is number => eta !== null).toSorted((a, b) => b - a)[0] ?? null;
  const controls = (
    <RunControls
      groupId={runGroup.id}
      scenarioId={runGroup.scenarioId}
      status={runGroup.status}
      hasUnfinished={runs.some((run) => run.status === "failed" || run.status === "cancelled")}
      usable={usable && terminal}
      reportId={status.reports[0]?.id ?? null}
      template="launch_pricing_memo"
      writeReport={writeReport}
    />
  );
  return (
    <ObservatoryWindow
      label="Simulated world"
      className="overflow-clip"
      header={
        <RunProgressHeader
          letter={data.letter}
          label={runGroup.label}
          templateLabel={data.scenario.templateLabel}
          status={runGroup.status}
          headline={groupHeadline(runs)}
          frontier={frontier}
          totalRounds={timeline.length}
          roundLabel={roundLabel}
          etaSeconds={etaSeconds}
          costUsd={runGroup.costUsd}
          capUsd={runGroup.maxGroupCostUsd}
          lanes={lanes}
          events={events}
          controls={controls}
        />
      }
    >
      <p className="sr-only" aria-live="polite">{announcement}</p>
      <div className="flex flex-col gap-stack p-gutter md:p-6">
        {runGroup.partialReason && runGroup.stoppedAfter ? (
          <Callout variant="risk" title="Stopped early">
            Stopped after {runGroup.stoppedAfter}: cost cap reached. Results so far are kept.
          </Callout>
        ) : null}
        {runGroup.status === "failed" ? (
          <ErrorState title="A replica failed." body="Finished replicas keep their rounds. Resume to retry the failed one, or open the log below for details." />
        ) : null}
        <MetricTiles aggregate={aggregate} agents={data.agents} />
        <RunSegments
          value={segment}
          onChange={onSegment}
          metrics={
            <>
              <div className="flex justify-end">
                <MoreMetricsSheet aggregate={aggregate} timeline={timeline} source={source} />
              </div>
              <MetricCharts
                aggregate={aggregate}
                timeline={timeline}
                segments={data.segments}
                events={events}
                frontier={frontier}
                live={!terminal}
                replicasUsed={replicasUsed}
                agents={data.agents}
                runLabel={runGroup.label}
                letter={data.letter}
                replicaRounds={data.replicaRounds}
                sentimentHist={data.sentimentHist}
                sharesOfVoice={data.sharesOfVoice}
                subjectName={data.scenario.subjectName}
              />
            </>
          }
          stream={
            <LiveFeed
              key={selected.id}
              runId={selected.id}
              replicaIndex={selected.replicaIndex}
              replicaCount={runs.length}
              dotFor={(index) => DOT[runs[index]?.status ?? "queued"] ?? "waiting"}
              onReplicaChange={(index) => setParam("replica", String(index))}
              initialPosts={data.posts.items}
              nextCursor={data.posts.nextCursor}
              active={!terminal}
              segments={data.segments}
              events={events}
              totalRounds={timeline.length}
              openPostId={search.get("post")}
              onOpenPost={(id) => setParam("post", id)}
              filters={filters}
              onFiltersChange={setFilters}
              platform={platform}
              onPlatformChange={setPlatform}
            />
          }
          events={<EventTimeline timeline={timeline} events={events} frontier={frontier} activeEventId={activeEvent?.id ?? null} onSelectEvent={onEvent} />}
        />
      </div>
      <LogDrawer lines={log.lines} replicaLabel={`Replica ${selected.replicaIndex + 1}`} switcher={`Replica ${selected.replicaIndex + 1} of ${runs.length}`} />
    </ObservatoryWindow>
  );
}
