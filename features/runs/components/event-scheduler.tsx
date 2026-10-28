"use client";

import { PlusIcon, Trash2Icon } from "lucide-react";
import { useId } from "react";

import { NativeSelect } from "@/components/shared/native-select";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";

import { eventProblem, type RunEventForm } from "../run-setup-model";

const MAX_EVENTS = 10;
const TITLE_MAX = 80;
const CONTENT_MAX = 800;
const AUTHOR_KINDS = [
  ["brand", "Launch post"],
  ["narrator", "Narrator"],
  ["competitor", "Competitor reaction"],
  ["media", "Media"],
] as const;

type SchedulerProps = Readonly<{
  events: readonly RunEventForm[];
  hours: readonly number[];
  onChange: (events: readonly RunEventForm[]) => void;
  errors?: Readonly<Record<number, string>>;
}>;

type RowProps = Readonly<{
  event: RunEventForm;
  index: number;
  problem: string | null;
  onPatch: (patch: Partial<RunEventForm>) => void;
  onRemove: () => void;
}>;

function EventRow({ event, index, problem, onPatch, onRemove }: RowProps) {
  const id = useId();
  return (
    <li className="flex flex-col gap-2 rounded-md border border-border bg-card p-3">
      <div className="flex flex-wrap items-end gap-2">
        <NativeSelect label="Kind" value={event.authorKind} onChange={(e) => onPatch({ authorKind: AUTHOR_KINDS.find(([value]) => value === e.target.value)?.[0] ?? event.authorKind })}>
          {AUTHOR_KINDS.map(([value, label]) => (
            <option key={value} value={value}>
              {label}
            </option>
          ))}
        </NativeSelect>
        <label className="flex flex-col gap-1 text-sm font-medium">
          Day
          <Input type="number" min={1} max={60} value={event.day} aria-invalid={problem ? true : undefined} aria-describedby={problem ? `${id}-problem` : undefined} onChange={(e) => onPatch({ day: Number(e.target.value) })} className="w-20" />
        </label>
        <label className="flex flex-col gap-1 text-sm font-medium">
          Time
          <Input type="time" value={event.time} onChange={(e) => onPatch({ time: e.target.value })} className="w-28" />
        </label>
        <label className="flex min-w-40 flex-1 flex-col gap-1 text-sm font-medium">
          Title
          <Input value={event.title} maxLength={TITLE_MAX} onChange={(e) => onPatch({ title: e.target.value })} />
        </label>
        <Button variant="ghost" size="icon-sm" aria-label={`Remove event ${index + 1}`} onClick={onRemove}>
          <Trash2Icon aria-hidden />
        </Button>
      </div>
      <label className="flex flex-col gap-1 text-sm font-medium">
        Content
        <Textarea value={event.content} rows={2} maxLength={CONTENT_MAX} onChange={(e) => onPatch({ content: e.target.value })} />
      </label>
      {problem ? (
        <p id={`${id}-problem`} role="alert" className="text-sm text-destructive">
          {problem}
        </p>
      ) : null}
    </li>
  );
}

/** Up to 10 events placed on the schedule (UI §5.4); an event outside it is flagged before Start run (FR-EVT-03). */
export function EventScheduler({ events, hours, onChange, errors }: SchedulerProps) {
  const patch = (index: number, change: Partial<RunEventForm>) =>
    onChange(events.map((e, i) => (i === index ? { ...e, ...change } : e)));
  return (
    <section aria-labelledby="events-heading" className="flex flex-col gap-3">
      <h3 id="events-heading" className="kicker">
        Events
      </h3>
      {events.length === 0 ? <p className="text-sm text-muted-foreground">No events: the world talks on its own.</p> : null}
      <ul className="flex flex-col gap-3">
        {events.map((event, index) => (
          <EventRow
            key={index}
            event={event}
            index={index}
            problem={errors?.[index] ?? eventProblem(event, hours)}
            onPatch={(change) => patch(index, change)}
            onRemove={() => onChange(events.filter((_, i) => i !== index))}
          />
        ))}
      </ul>
      <div>
        <Button
          variant="secondary"
          size="sm"
          icon={<PlusIcon aria-hidden />}
          disabled={events.length >= MAX_EVENTS}
          onClick={() =>
            onChange([...events, { day: 1, time: "12:00", title: "", content: "", authorKind: "brand", platform: "feed" }])
          }
        >
          Add event
        </Button>
      </div>
    </section>
  );
}
