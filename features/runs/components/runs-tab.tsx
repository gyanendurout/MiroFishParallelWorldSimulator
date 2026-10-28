import Link from "next/link";
import type { ReactNode } from "react";

import { EmptyState } from "@/components/shared/empty-state";
import { StatusPill, pillForRunStatus, type RunStatusValue } from "@/components/shared/status-pill";
import { buttonVariants } from "@/components/ui/button-variants";
import { formatDate, formatDuration, formatUsd } from "@/lib/utils/format";
import { runLetters } from "@/lib/utils/run-letters";
import { runHref, scenarioHref } from "@/lib/utils/routes";

export type RunGroupRow = Readonly<{
  id: string;
  worldId: string;
  label: string;
  status: RunStatusValue;
  replicas: number;
  baseSeed: number;
  costUsd: number;
  createdAt: string;
  startedAt: string | null;
  completedAt: string | null;
}>;

type RunsTabProps = Readonly<{
  scenarioId: string;
  groups: readonly RunGroupRow[];
  worldVersions: Readonly<Record<string, number>>;
  canStart: boolean;
  /** Slot: the world version menu (PD-35, composed in app/). */
  worldHeader?: ReactNode;
}>;

function durationOf(group: RunGroupRow): string {
  if (!group.startedAt) return "—";
  const end = group.completedAt ? Date.parse(group.completedAt) : null;
  if (end !== null) return formatDuration((end - Date.parse(group.startedAt)) / 1000);
  return group.status === "running" || group.status === "queued" ? "running" : "—";
}

/** UI §6.3 Runs: world header + New run, then one row per run group (letter, world version, status, cost, duration). */
export function RunsTab({ scenarioId, groups, worldVersions, canStart, worldHeader }: RunsTabProps) {
  const letters = runLetters(groups);
  const ordered = groups.toSorted((a, b) => a.createdAt.localeCompare(b.createdAt));
  const baselineSeed = ordered[0]?.baseSeed;
  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-wrap items-center gap-3">
        {worldHeader}
        {canStart ? (
          <Link
            href={scenarioHref(scenarioId, { tab: "runs", new: "1" })}
            scroll={false}
            className={buttonVariants({ variant: "primary" }) + " ml-auto"}
          >
            New run
          </Link>
        ) : null}
      </div>
      {groups.length === 0 ? (
        <EmptyState
          title="No runs yet."
          body="A run lets the world talk for about a week of simulated time and measures what changes."
          action={
            canStart ? (
              <Link href={scenarioHref(scenarioId, { tab: "runs", new: "1" })} scroll={false} className={buttonVariants({ variant: "primary" })}>
                Start run
              </Link>
            ) : undefined
          }
        />
      ) : (
        <div className="relative overflow-x-auto rounded-md border border-border">
          <table className="w-full min-w-176 text-left text-md">
            <caption className="sr-only">Run groups</caption>
            <thead className="bg-muted text-sm">
              <tr>
                {["Run", "World", "Status", "Replicas", "Cost", "Started", "Duration"].map((h) => (
                  <th key={h} scope="col" className="px-3 py-2 font-semibold">
                    {h}
                  </th>
                ))}
                <th scope="col" className="px-3 py-2">
                  <span className="sr-only">Actions</span>
                </th>
              </tr>
            </thead>
            <tbody>
              {ordered.map((group) => (
                <tr key={group.id} className="border-t border-border">
                  <td className="px-3 py-3 font-semibold">
                    {letters.get(group.id)} · {group.label}
                  </td>
                  <td className="readout px-3 py-3">v{worldVersions[group.worldId] ?? "?"}</td>
                  <td className="px-3 py-3">
                    <span className="flex flex-wrap items-center gap-2">
                      <StatusPill status={pillForRunStatus(group.status)} />
                      {baselineSeed !== undefined && group.baseSeed !== baselineSeed ? (
                        <span className="rounded-full bg-warning-wash px-2 text-xs text-warning-ink">unpaired</span>
                      ) : null}
                    </span>
                  </td>
                  <td className="readout px-3 py-3">{group.replicas}</td>
                  <td className="readout px-3 py-3">{formatUsd(group.costUsd)}</td>
                  <td className="readout px-3 py-3">{formatDate(group.startedAt ?? group.createdAt)}</td>
                  <td className="readout px-3 py-3">{durationOf(group)}</td>
                  <td className="px-3 py-3">
                    <span className="flex gap-3 text-sm">
                      <Link href={runHref(group.id)} className="underline underline-offset-4">
                        Open<span className="sr-only"> run {letters.get(group.id)}</span>
                      </Link>
                      {canStart ? (
                        <Link
                          href={scenarioHref(scenarioId, { tab: "runs", new: "1", variantOf: group.id })}
                          scroll={false}
                          className="underline underline-offset-4"
                        >
                          Create variant<span className="sr-only"> from run {letters.get(group.id)}</span>
                        </Link>
                      ) : null}
                    </span>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
