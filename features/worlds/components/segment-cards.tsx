import { SegmentChip } from "@/components/shared/segment-chip";
import { formatPercent, formatSentiment } from "@/lib/utils/format";

import type { WorldPageDto } from "../contract-stub";

const DOTS = [1, 2, 3, 4, 5] as const;

function Dots({ value }: Readonly<{ value: number }>) {
  return (
    <span role="img" aria-label={`${value} of 5`} className="inline-flex gap-0.5 align-middle">
      {DOTS.map((dot) => (
        <span key={dot} className={dot <= value ? "size-1.5 rounded-full bg-foreground" : "size-1.5 rounded-full bg-border-strong"} />
      ))}
    </span>
  );
}

type Props = Readonly<{
  segments: WorldPageDto["segments"];
  slots: Readonly<Record<string, number>>;
}>;

/** One paper card per segment (UI §6.3 World): share, description, baselines, concerns, triggers. */
export function SegmentCards({ segments, slots }: Props) {
  return (
    <ul className="grid gap-6 md:grid-cols-2 xl:grid-cols-3">
      {segments.map((segment) => (
        <li
          key={segment.id}
          className="flex flex-col gap-3 rounded-lg border border-border bg-card p-5 shadow-sheet"
        >
          <div className="flex items-start justify-between gap-2">
            <SegmentChip name={segment.name} slot={slots[segment.id] ?? 1} share={segment.share} />
            {segment.isSkeptic ? <span className="kicker text-warning-ink">Skeptic</span> : null}
          </div>
          <p className="text-md">{segment.description}</p>
          <dl className="readout grid grid-cols-3 gap-2 text-sm">
            <div>
              <dt className="text-xs text-muted-foreground">Awareness</dt>
              <dd>{formatPercent(segment.baseline.awareness)}</dd>
            </div>
            <div>
              <dt className="text-xs text-muted-foreground">Sentiment</dt>
              <dd>{formatSentiment(segment.baseline.sentiment)}</dd>
            </div>
            <div>
              <dt className="text-xs text-muted-foreground">Intent</dt>
              <dd>{formatPercent(segment.baseline.intent)}</dd>
            </div>
          </dl>
          <div>
            <p className="kicker">Concerns</p>
            <ul className="list-inside list-disc text-sm text-muted-foreground">
              {segment.concerns.slice(0, 2).map((c) => (
                <li key={c}>{c}</li>
              ))}
            </ul>
          </div>
          <div>
            <p className="kicker">Triggers</p>
            <ul className="list-inside list-disc text-sm text-muted-foreground">
              {segment.persuasionTriggers.slice(0, 2).map((t) => (
                <li key={t}>{t}</li>
              ))}
            </ul>
          </div>
          <p className="text-sm">
            Price sensitivity <Dots value={segment.priceSensitivity} />
          </p>
        </li>
      ))}
    </ul>
  );
}
