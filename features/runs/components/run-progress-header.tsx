import type { ReactNode } from "react";

import { CostBadge } from "@/components/shared/cost-badge";
import { StatusPill, pillForRunStatus, type RunStatusValue } from "@/components/shared/status-pill";
import { formatEta } from "@/lib/utils/format";

import type { ReplicaLane } from "../view-models";
import { EventFlags } from "./event-flags";
import { ReplicaLanes } from "./replica-lanes";
import { RoundTicker } from "./round-ticker";
import type { RunEventDto } from "../contract-stub";

type RunProgressHeaderProps = Readonly<{
  letter: string;
  label: string;
  templateLabel: string;
  status: RunStatusValue;
  headline: string;
  frontier: number;
  totalRounds: number;
  roundLabel: string | null;
  etaSeconds: number | null;
  costUsd: number;
  capUsd: number;
  lanes: readonly ReplicaLane[];
  events: readonly RunEventDto[];
  controls: ReactNode;
}>;

const QUEUED_NOTE = "Waiting for a worker, usually under a minute.";

/** Progress header on the glass: kicker, status, ticker, cost, event flags, replica lanes, controls. */
export function RunProgressHeader(props: RunProgressHeaderProps) {
  const { status, frontier } = props;
  return (
    <header className="flex flex-col gap-4 border-b border-border bg-card/95 px-gutter py-4 md:px-6">
      <div className="flex flex-wrap items-start justify-between gap-x-6 gap-y-3">
        <div className="flex min-w-0 flex-col gap-1.5">
          <p className="kicker">
            Run {props.letter} · “{props.label}” · {props.templateLabel}
          </p>
          <div className="flex flex-wrap items-center gap-3">
            <StatusPill live status={pillForRunStatus(status)} />
            <h1 className="text-lg font-semibold">{props.headline}</h1>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
          <RoundTicker round={frontier} total={props.totalRounds} />
          {props.roundLabel ? <span className="readout hidden text-sm text-ink-2 md:inline">{props.roundLabel}</span> : null}
          {props.etaSeconds !== null && status === "running" ? (
            <span className="readout hidden text-sm text-ink-2 md:inline">{formatEta(props.etaSeconds)}</span>
          ) : null}
          <CostBadge variant="run" amountUsd={props.costUsd} capUsd={props.capUsd} />
        </div>
      </div>
      {status === "queued" ? <p className="text-sm text-muted-foreground">{QUEUED_NOTE}</p> : null}
      <EventFlags events={props.events} frontier={frontier} />
      <ReplicaLanes lanes={props.lanes} />
      {props.controls}
    </header>
  );
}
