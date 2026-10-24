"use client";

import { SlidersHorizontalIcon } from "lucide-react";
import { useState } from "react";

import { dayTicks, type ValueUnit } from "@/components/charts/axis";
import { singleSeriesColor } from "@/components/charts/palette";
import { TrajectoryFigure } from "@/components/charts/trajectory-figure";
import { Button } from "@/components/ui/button";
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from "@/components/ui/sheet";

import { labelForX, xDomainOf } from "../timeline-axes";
import { trajectoryFromAggregate, type AggregateLike, type RoundSlot } from "../view-models";

type Extra = Readonly<{ key: string; title: string; unit: ValueUnit; zero?: boolean }>;
const EXTRA_METRICS: readonly Extra[] = [
  { key: "eiIndex", title: "Polarisation (E-I index)", unit: "score", zero: true },
  { key: "engagementGini", title: "Attention concentration (Gini)", unit: "share" },
  { key: "sentimentSd", title: "Stance diversity", unit: "score" },
  { key: "virality", title: "Virality", unit: "index" },
];
const COMPACT_HEIGHT = 160;
const SHEET_TICKS = 5;

type MoreMetricsSheetProps = Readonly<{ aggregate: AggregateLike | null; timeline: readonly RoundSlot[]; source: string }>;

/** "More metrics" (secondary): compact banded trajectories for the four secondary metrics. */
export function MoreMetricsSheet({ aggregate, timeline, source }: MoreMetricsSheetProps) {
  const [open, setOpen] = useState(false);
  const [start, end] = xDomainOf(timeline);
  return (
    <>
      <Button variant="secondary" icon={<SlidersHorizontalIcon aria-hidden />} onClick={() => setOpen(true)}>
        More metrics
      </Button>
      <Sheet open={open} onOpenChange={setOpen}>
        <SheetContent side="right" className="w-full overflow-y-auto sm:max-w-xl">
          <SheetHeader>
            <SheetTitle className="font-heading text-display-sm">More metrics</SheetTitle>
            <SheetDescription>Median and 10–90% band across replicas.</SheetDescription>
          </SheetHeader>
          <div className="flex flex-col gap-4 px-4 pb-6">
            {EXTRA_METRICS.map((metric) => (
              <TrajectoryFigure
                key={metric.key}
                id={`fig-${metric.key}`}
                title={metric.title}
                source={source}
                metric={metric.title}
                unit={metric.unit}
                zeroBaseline={metric.zero}
                height={COMPACT_HEIGHT}
                xDomain={[start, end]}
                xTicks={dayTicks(start, end, SHEET_TICKS)}
                labelX={(x) => labelForX(x, timeline)}
                formatX={(x) => labelForX(x, timeline)}
                series={[trajectoryFromAggregate(aggregate, metric.key, timeline, { id: metric.key, label: metric.title, color: singleSeriesColor("paper") })]}
                state={aggregate && aggregate.byRound.length > 0 ? "ready" : "empty"}
              />
            ))}
          </div>
        </SheetContent>
      </Sheet>
    </>
  );
}
