import { VIZ } from "@/components/charts/palette";
import { formatSentiment } from "@/lib/utils/format";

import { sentimentBin } from "../feed-model";

const TRACK = 40;

/** 40 px centred track, marker at the value in its sentiment-bin colour, signed readout (never colour alone). */
export function SentimentMeter({ value }: { readonly value: number }) {
  const clamped = Math.max(-1, Math.min(1, value));
  const color = VIZ.sentiment[sentimentBin(clamped)] ?? VIZ.other;
  return (
    <span className="inline-flex items-center gap-2">
      <span aria-hidden className="relative h-1 rounded-full bg-muted" style={{ width: TRACK }}>
        <span className="absolute inset-y-[-3px] left-1/2 w-px bg-border-strong" />
        <span
          className="absolute top-1/2 size-2.5 -translate-x-1/2 -translate-y-1/2 rounded-full ring-2 ring-card"
          style={{ left: `${((clamped + 1) / 2) * 100}%`, backgroundColor: color }}
        />
      </span>
      <span className="readout text-xs text-ink-2">
        <span className="sr-only">Sentiment </span>
        {formatSentiment(clamped)}
      </span>
    </span>
  );
}
