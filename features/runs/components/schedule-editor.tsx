"use client";

import { PlusIcon, Trash2Icon } from "lucide-react";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";

import { scheduleRows } from "../run-setup-model";

const MIN_HOURS = 1;
const MAX_HOURS = 48;
const MIN_ROUNDS = 1;
const MAX_ROUNDS = 30;

type EditorProps = Readonly<{ hours: readonly number[]; onChange: (hours: readonly number[]) => void }>;

/** A table of rounds: hours (1–48), start and label per round; 1–30 rounds (API R14). */
export function ScheduleEditor({ hours, onChange }: EditorProps) {
  const rows = scheduleRows(hours);
  const setHours = (index: number, value: number) =>
    onChange(hours.map((h, i) => (i === index ? Math.min(MAX_HOURS, Math.max(MIN_HOURS, value || MIN_HOURS)) : h)));
  return (
    <div className="flex flex-col gap-3">
      <div className="relative max-h-64 overflow-auto rounded-md border border-border">
        <table className="w-full text-left text-sm">
          <caption className="sr-only">Round schedule</caption>
          <thead className="sticky top-0 bg-muted">
            <tr>
              <th scope="col" className="px-3 py-1.5">Round</th>
              <th scope="col" className="px-3 py-1.5">Hours</th>
              <th scope="col" className="px-3 py-1.5">Start</th>
              <th scope="col" className="px-3 py-1.5">Label</th>
              <th scope="col" className="px-3 py-1.5"><span className="sr-only">Remove</span></th>
            </tr>
          </thead>
          <tbody>
            {rows.map((row, index) => (
              <tr key={row.round} className="border-t border-border">
                <td className="readout px-3 py-1">{row.round}</td>
                <td className="px-3 py-1">
                  <Input
                    type="number"
                    aria-label={`Hours in round ${row.round}`}
                    min={MIN_HOURS}
                    max={MAX_HOURS}
                    value={row.hours}
                    onChange={(event) => setHours(index, Number(event.target.value))}
                    className="h-8 w-20"
                  />
                </td>
                <td className="readout px-3 py-1">{row.start}</td>
                <td className="px-3 py-1">{row.label}</td>
                <td className="px-3 py-1">
                  <Button
                    variant="ghost"
                    size="icon-sm"
                    aria-label={`Remove round ${row.round}`}
                    disabled={hours.length <= MIN_ROUNDS}
                    onClick={() => onChange(hours.filter((_, i) => i !== index))}
                  >
                    <Trash2Icon aria-hidden />
                  </Button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <Button
          variant="secondary"
          size="sm"
          icon={<PlusIcon aria-hidden />}
          disabled={hours.length >= MAX_ROUNDS}
          onClick={() => onChange([...hours, hours.at(-1) ?? 12])}
        >
          Add round
        </Button>
        <Button
          variant="ghost"
          size="sm"
          disabled={hours.length + 3 > MAX_ROUNDS}
          onClick={() => onChange([...hours, ...Array.from({ length: 3 }, () => hours.at(-1) ?? 12)])}
        >
          Repeat last × 3
        </Button>
        <span className="text-sm text-muted-foreground">1–30 rounds · 1–48 h each</span>
      </div>
    </div>
  );
}
