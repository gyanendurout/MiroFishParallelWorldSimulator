import { formatRoundTooltip } from "@/lib/utils/format";

import type { ScheduleRow } from "../run-setup-model";

const WIDTH = 320;
const HEIGHT = 36;
const PAD = 8;
const MINUTES_PER_HOUR = 60;
const MINUTES_PER_DAY = 1440;

type StripProps = Readonly<{
  rows: readonly ScheduleRow[];
  events: readonly Readonly<{ day: number; time: string }>[];
}>;

/** An SVG strip of round starts with day ticks and event markers (token colours only). */
export function ScheduleStrip({ rows, events }: StripProps) {
  const last = rows.at(-1);
  if (!last) return null;
  const startMinute = rows[0]?.startMinute ?? 0;
  const endMinute = last.startMinute + last.hours * MINUTES_PER_HOUR;
  const span = Math.max(1, endMinute - startMinute);
  const x = (minute: number) => PAD + ((minute - startMinute) / span) * (WIDTH - PAD * 2);
  const days = Math.ceil(endMinute / MINUTES_PER_DAY);
  return (
    <svg
      role="img"
      aria-label={`${rows.length} rounds over ${days} days${events.length ? `, ${events.length} events` : ""}`}
      viewBox={`0 0 ${WIDTH} ${HEIGHT}`}
      className="h-9 w-full"
    >
      <line x1={PAD} x2={WIDTH - PAD} y1={22} y2={22} stroke="var(--viz-axis)" />
      {rows.map((row) => (
        <line key={row.round} x1={x(row.startMinute)} x2={x(row.startMinute)} y1={18} y2={26} stroke="var(--foreground)">
          <title>{formatRoundTooltip(row.round, row.startMinute, row.hours)}</title>
        </line>
      ))}
      {Array.from({ length: days }, (_, d) => d + 1)
        .filter((day) => day * MINUTES_PER_DAY > startMinute && day * MINUTES_PER_DAY < endMinute)
        .map((day) => (
          <text key={day} x={x(day * MINUTES_PER_DAY)} y={12} textAnchor="middle" fontSize={12} fill="var(--muted-foreground)">
            D{day + 1}
          </text>
        ))}
      {events.map((event, index) => {
        const [hh = 0, mm = 0] = event.time.split(":").map(Number);
        const minute = (event.day - 1) * MINUTES_PER_DAY + hh * MINUTES_PER_HOUR + mm;
        if (minute < startMinute || minute >= endMinute) return null;
        return <circle key={index} cx={x(minute)} cy={22} r={4} fill="var(--primary)" />;
      })}
    </svg>
  );
}
