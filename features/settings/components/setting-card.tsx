import { CircleCheckIcon, CircleXIcon, TriangleAlertIcon } from "lucide-react";
import type { ReactNode } from "react";
import { useId } from "react";

import { cn } from "@/lib/utils";

import type { SettingRow, Tone } from "../view-models";

const TONE_ICON: Record<Tone, typeof CircleCheckIcon> = {
  ok: CircleCheckIcon,
  warning: TriangleAlertIcon,
  destructive: CircleXIcon,
};
const TONE_TEXT: Record<Tone, string> = {
  ok: "text-foreground",
  warning: "text-warning-ink",
  destructive: "text-negative-ink",
};
const TONE_WORD: Record<Tone, string> = {
  ok: "Healthy",
  warning: "Needs attention",
  destructive: "Failing",
};

function Value({ row }: { readonly row: SettingRow }) {
  const Icon = row.tone ? TONE_ICON[row.tone] : null;
  return (
    <dd className="flex min-w-0 flex-col gap-0.5">
      <span className={cn("flex min-w-0 items-start gap-2 text-md", row.tone ? TONE_TEXT[row.tone] : null)}>
        {Icon && row.tone ? (
          <>
            <Icon aria-hidden className="mt-0.5 size-4 shrink-0" />
            <span className="sr-only">{TONE_WORD[row.tone]}: </span>
          </>
        ) : null}
        <span className="min-w-0 text-pretty break-words">{row.value}</span>
      </span>
      <span className="readout text-xs text-muted-foreground">{row.env}</span>
    </dd>
  );
}

type SettingCardProps = Readonly<{
  title: string;
  rows: readonly SettingRow[];
  /** Short line under the title (what the card is for). */
  note?: string;
  footer?: ReactNode;
  className?: string;
}>;

/**
 * One read-only group of settings (UI §6.7): a kicker, then ruled rows of label, value and the environment variable
 * that sets it in readout type. No inputs; secrets arrive as "configured" or "missing" only.
 */
export function SettingCard({ title, rows, note, footer, className }: SettingCardProps) {
  const headingId = useId();
  return (
    <section
      aria-labelledby={headingId}
      className={cn("flex flex-col gap-4 rounded-lg border border-border bg-card px-6 pt-5 pb-6 shadow-sheet", className)}
    >
      <header className="flex flex-col gap-1">
        <h2 id={headingId} className="kicker">
          {title}
        </h2>
        {note ? <p className="text-sm text-muted-foreground">{note}</p> : null}
      </header>
      <dl className="flex flex-col divide-y divide-border">
        {rows.map((row) => (
          <div key={row.env + row.label} className="grid gap-x-6 gap-y-0.5 py-2.5 first:pt-0 last:pb-0 sm:grid-cols-[9rem_minmax(0,1fr)]">
            <dt className="text-sm text-muted-foreground">{row.label}</dt>
            <Value row={row} />
          </div>
        ))}
      </dl>
      {footer ? <footer className="readout text-xs text-muted-foreground">{footer}</footer> : null}
    </section>
  );
}
